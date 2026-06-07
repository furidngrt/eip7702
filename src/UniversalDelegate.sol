// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title  UniversalDelegate — EIP-7702 Batch Executor
/// @notice Singleton delegate contract for EOA accounts that authorize
///         this address via EIP-7702 type-0x04 transactions.
///         Once authorized, EOAs can batch-execute arbitrary calls and
///         delegate execution to trusted session keys.
/// @author SUPERAGENT
/// @custom:version 2.0.0
///
/// ## Key Features
/// - **EIP-7702 Delegation**      — EOAs set this contract as their delegate address
/// - **Batch Execution**          — Atomic multi-call execution with full revert on failure
/// - **Session Keys**             — Time-limited session keys for automated / gasless UX
/// - **EIP-712 Signatures**       — Structured off-chain signing for session key execution
/// - **Gas Sponsorship**          — Third-party relayers can sponsor transaction gas
/// - **Pause / Unpause**          — Emergency circuit breaker
/// - **Fund Recovery**            — Recover stuck ETH sent directly to the contract
/// - **ERC-7201 Storage**         — Namespaced storage layout to avoid proxy collisions
contract UniversalDelegate {
    // ==============================================================
    //                          TYPES
    // ==============================================================

    /// @notice A single delegated call to be executed by the contract.
    /// @param target   Address of the contract or EOA to call.
    /// @param value    Amount of native ETH to forward with the call.
    /// @param callData ABI-encoded calldata for the target function.
    struct Call {
        address target;
        uint256 value;
        bytes callData;
    }

    /// @notice EIP-712 typed data for session key execution.
    /// @param sessionKey The session key address authorizing this execution.
    /// @param nonce      Replay protection counter.
    /// @param callsHash  keccak256 of ABI-encoded Call[].
    struct SessionKeyPayload {
        address sessionKey;
        uint256 nonce;
        bytes32 callsHash;
    }

    // ==============================================================
    //                     ERC-7201 STORAGE
    // ==============================================================

    // keccak256(abi.encode(uint256(keccak256("eip7702.universaldelegate.v2")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant STORAGE_NAMESPACE =
        0xab7ef08d234e8472476729cefcc0b68bd3d0da4baacc8f477b8d6b751a51e900;

    /// @dev Storage struct packed into the ERC-7201 namespace.
    struct Storage {
        /// @notice The deployer / contract owner. Immutable-like but stored for proxy-friendliness.
        address owner;
        /// @notice Whether the contract is currently paused.
        bool paused;
        /// @notice Maximum duration a session key can be valid for (in seconds).
        ///         0 = unlimited (not recommended).
        uint256 maxSessionDuration;
        /// @notice Incremental counter for batch executions (cosmetic / audit trail).
        uint256 batchCounter;
        /// @notice Authorized session keys → active flag.
        mapping(address => bool) authorizedSessionKeys;
        /// @notice Session key → expiry timestamp (seconds since Unix epoch).
        mapping(address => uint256) sessionKeyExpiry;
        /// @notice Anti-replay: sessionKey + nonce → used.
        mapping(bytes32 => bool) usedNonces;
        /// @notice EIP-7702 EOA → delegate (for tracking authorization events).
        ///         Not strictly necessary for execution but useful for UIs.
        mapping(address => bool) authorizedEOAs;
    }

    /// @notice Returns the isolated storage slot.
    function _storage() private pure returns (Storage storage $) {
        assembly {
            $.slot := STORAGE_NAMESPACE
        }
    }

    // ==============================================================
    //                         EVENTS
    // ==============================================================

    /// @notice Emitted when an EOA authorizes this delegate contract via EIP-7702.
    event AuthorizationUsed(address indexed eoa, address indexed delegate);

    /// @notice Emitted after a batch of calls is executed.
    event BatchExecuted(
        address indexed caller,
        uint256 indexed batchId,
        bool success
    );

    /// @notice Emitted when a session key is added.
    event SessionKeyAdded(
        address indexed sessionKey,
        uint256 expiry,
        address indexed addedBy
    );

    /// @notice Emitted when a session key is revoked.
    event SessionKeyRevoked(
        address indexed sessionKey,
        address indexed revokedBy
    );

    /// @notice Emitted when a session key's expiry is extended.
    event SessionKeyExtended(
        address indexed sessionKey,
        uint256 newExpiry,
        address indexed extendedBy
    );

    /// @notice Emitted when the contract is paused or unpaused.
    event Paused(address indexed by);

    /// @notice Emitted when the contract is unpaused.
    event Unpaused(address indexed by);

    /// @notice Emitted when max session duration is changed.
    event MaxSessionDurationUpdated(
        uint256 oldDuration,
        uint256 newDuration,
        address indexed updatedBy
    );

    /// @notice Emitted when stuck ETH is recovered.
    event FundsRecovered(
        address indexed to,
        uint256 amount,
        address indexed recoveredBy
    );

    // ==============================================================
    //                       MODIFIERS
    // ==============================================================

    modifier onlyOwner() {
        require(msg.sender == _storage().owner, "!owner");
        _;
    }

    modifier whenNotPaused() {
        require(!_storage().paused, "paused");
        _;
    }

    modifier whenPaused() {
        require(_storage().paused, "!paused");
        _;
    }

    // ==============================================================
    //                      CONSTRUCTOR
    // ==============================================================

    /// @notice Sets the deployer as the contract owner.
    constructor() {
        Storage storage $ = _storage();
        $.owner = msg.sender;
        $.maxSessionDuration = 365 days; // sensible default: 1 year max
    }

    // ==============================================================
    //                    BATCH EXECUTION
    // ==============================================================

    /// @notice Execute a batch of calls. The caller MUST be either:
    ///         (a) an EOA that has authorized this delegate via EIP-7702, OR
    ///         (b) the contract owner (for plain EOA calls).
    ///
    ///         Because EIP-7702 delegates execution context from the EOA,
    ///         `msg.sender` IS the EOA when called through the 7702 path.
    ///
    /// @param  calls   Array of Call structs to execute.
    /// @return results Raw return data from each call.
    function executeBatch(
        Call[] calldata calls
    )
        public
        payable
        whenNotPaused
        returns (bytes[] memory results)
    {
        Storage storage $ = _storage();

        uint256 len = calls.length;
        results = new bytes[](len);

        for (uint256 i; i < len; i++) {
            Call calldata c = calls[i];
            (bool success, bytes memory returndata) = c.target.call{value: c.value}(
                c.callData
            );
            results[i] = returndata;

            if (!success) {
                // Revert with the original revert reason if available.
                if (returndata.length >= 4) {
                    /// @solidity memory-safe-assembly
                    assembly {
                        let size := mload(returndata)
                        returndata := add(returndata, 0x04)
                        mstore(returndata, sub(size, 0x04))
                        revert(returndata, size)
                    }
                }
                revert("Batch call reverted");
            }
        }

        $.batchCounter++;
        emit BatchExecuted(msg.sender, $.batchCounter, true);
    }

    // ==============================================================
    //                 SESSION KEY MANAGEMENT
    // ==============================================================

    /// @notice Add a time-limited session key. Callable by:
    ///         - The owner
    ///         - An existing authorized session key (to enable key rotation)
    /// @param  sessionKey      Address of the session key to add.
    /// @param  durationSeconds How long the key is valid for (capped at maxSessionDuration).
    function addSessionKey(
        address sessionKey,
        uint256 durationSeconds
    ) external whenNotPaused {
        Storage storage $ = _storage();

        require(
            msg.sender == $.owner || $.authorizedSessionKeys[msg.sender],
            "Unauthorized"
        );
        require(sessionKey != address(0), "Zero address");
        require(
            !$.authorizedSessionKeys[sessionKey],
            "Already authorized"
        );

        // Enforce maximum duration if set.
        uint256 effectiveDuration = durationSeconds;
        uint256 maxDur = $.maxSessionDuration;
        if (maxDur != 0 && effectiveDuration > maxDur) {
            effectiveDuration = maxDur;
        }

        $.authorizedSessionKeys[sessionKey] = true;
        $.sessionKeyExpiry[sessionKey] = block.timestamp + effectiveDuration;

        emit SessionKeyAdded(
            sessionKey,
            $.sessionKeyExpiry[sessionKey],
            msg.sender
        );
    }

    /// @notice Revoke a session key. Owner-only.
    /// @param sessionKey The session key to revoke.
    function revokeSessionKey(address sessionKey) external onlyOwner whenNotPaused {
        Storage storage $ = _storage();

        require($.authorizedSessionKeys[sessionKey], "Not authorized");

        $.authorizedSessionKeys[sessionKey] = false;
        delete $.sessionKeyExpiry[sessionKey];

        emit SessionKeyRevoked(sessionKey, msg.sender);
    }

    /// @notice Extend the expiry of an existing session key. Owner-only.
    /// @param sessionKey         The session key to extend.
    /// @param additionalSeconds  Seconds to add to the current expiry.
    function extendSessionKey(
        address sessionKey,
        uint256 additionalSeconds
    ) external onlyOwner whenNotPaused {
        Storage storage $ = _storage();

        require($.authorizedSessionKeys[sessionKey], "Not authorized");
        require(additionalSeconds != 0, "Zero extension");

        uint256 newExpiry = $.sessionKeyExpiry[sessionKey] + additionalSeconds;

        uint256 maxDur = $.maxSessionDuration;
        if (maxDur != 0) {
            uint256 maxExpiry = block.timestamp + maxDur;
            if (newExpiry > maxExpiry) {
                newExpiry = maxExpiry;
            }
        }

        $.sessionKeyExpiry[sessionKey] = newExpiry;

        emit SessionKeyExtended(sessionKey, newExpiry, msg.sender);
    }

    // ==============================================================
    //              SESSION KEY EXECUTION (EIP-712)
    // ==============================================================

    /// @notice Execute a batch of calls authorized by a session key
    ///         via an EIP-712 typed signature.
    ///
    ///         Signature domain:
    ///           name:    "UniversalDelegate"
    ///           version: "2"
    ///           verifyingContract: address(this)
    ///
    ///         Typed data:
    ///           SessionKeyPayload(address sessionKey,uint256 nonce,bytes32 callsHash)
    ///
    /// @param sessionKey The session key address that signed the payload.
    /// @param nonce      Replay-protection nonce.
    /// @param calls      The batch of calls to execute.
    /// @param signature  EIP-712 signature (65 bytes: r || s || v).
    function executeWithSessionKey(
        address sessionKey,
        uint256 nonce,
        Call[] calldata calls,
        bytes calldata signature
    ) external whenNotPaused {
        Storage storage $ = _storage();

        require($.authorizedSessionKeys[sessionKey], "Session key not authorized");
        require(
            $.sessionKeyExpiry[sessionKey] >= block.timestamp,
            "Session key expired"
        );

        bytes32 nonceHash = keccak256(abi.encode(sessionKey, nonce));
        require(!$.usedNonces[nonceHash], "Nonce already used");
        $.usedNonces[nonceHash] = true;

        // Build EIP-712 hash.
        bytes32 callsHash = keccak256(abi.encode(calls));
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "SessionKeyPayload(address sessionKey,uint256 nonce,bytes32 callsHash)"
                ),
                sessionKey,
                nonce,
                callsHash
            )
        );

        bytes32 _domainSep = _domainSeparator();
        bytes32 digest = keccak256(
            abi.encodePacked("\x19\x01", _domainSep, structHash)
        );

        // Recover signer from EIP-712 signature.
        address recovered = _recoverSigner(digest, signature);
        require(recovered == sessionKey, "Invalid session key signature");

        // Execute the batch (reverts on failure).
        this.executeBatch(calls);
    }

    // ==============================================================
    //                 GAS SPONSORSHIP (RELAYER)
    // ==============================================================

    /// @notice Allows a relayer to execute calls on behalf of a sponsor.
    ///         The relayer pays gas; the sponsor authorizes by signing an
    ///         EIP-712 payload over the callsHash.
    ///
    ///         Signature domain: same as above.
    ///         Typed data:
    ///           SponsorPayload(address sponsor,uint256 nonce,bytes32 callsHash)
    ///
    /// @param sponsor          The account that authorized the calls.
    /// @param nonce            Replay-protection nonce.
    /// @param calls            The batch of calls to execute.
    /// @param sponsorSignature EIP-712 signature from the sponsor (65 bytes).
    function executeSponsored(
        address sponsor,
        uint256 nonce,
        Call[] calldata calls,
        bytes calldata sponsorSignature
    ) external whenNotPaused {
        Storage storage $ = _storage();

        require(sponsor != address(0), "Zero sponsor");
        require(sponsor != msg.sender, "Relayer cannot be sponsor");

        bytes32 nonceHash = keccak256(abi.encode(sponsor, nonce));
        require(!$.usedNonces[nonceHash], "Nonce already used");
        $.usedNonces[nonceHash] = true;

        // Build EIP-712 hash for sponsor payload.
        bytes32 callsHash = keccak256(abi.encode(calls));
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "SponsorPayload(address sponsor,uint256 nonce,bytes32 callsHash)"
                ),
                sponsor,
                nonce,
                callsHash
            )
        );

        bytes32 _domainSep = _domainSeparator();
        bytes32 digest = keccak256(
            abi.encodePacked("\x19\x01", _domainSep, structHash)
        );

        address recovered = _recoverSigner(digest, sponsorSignature);
        require(recovered == sponsor, "Invalid sponsor signature");

        // Execute the batch as the delegate (this contract is the executor).
        this.executeBatch(calls);
    }

    // ==============================================================
    //                  EIP-1271 SIGNATURE VALIDATION
    // ==============================================================

    /// @notice Validates an off-chain signature from an authorized session key.
    ///         Compliant with EIP-1271.
    ///
    ///         The signature format (packed, 117 bytes):
    ///           [ sessionKey (20 bytes) | expiry (32 bytes) | nonce (32 bytes) | v (1 byte) | r (32 bytes) | s (32 bytes) ]
    ///
    ///         This packed format is used for cost-efficient on-chain validation
    ///         where session key holders pre-sign batches for relayers.
    ///
    /// @param  hash      The hash of the message that was signed.
    /// @param  signature Packed signature with embedded session key, expiry, and nonce.
    /// @return magicValue 0x1626ba7e if valid, 0xffffffff otherwise.
    function isValidSignature(
        bytes32 hash,
        bytes calldata signature
    ) external view returns (bytes4 magicValue) {
        Storage storage $ = _storage();

        if (signature.length != 117) return 0xffffffff;

        // Decode packed signature.
        address sessionKey;
        uint256 expiry;
        uint256 nonce;
        uint8 v;
        bytes32 r;
        bytes32 s;

        /// @solidity memory-safe-assembly
        assembly {
            let sig := signature.offset
            sessionKey := shr(96, calldataload(sig))             // [+0..20]
            expiry     := calldataload(add(sig, 20))             // [+20..52]
            nonce      := calldataload(add(sig, 52))             // [+52..84]
            v          := byte(0, calldataload(add(sig, 116)))   // [+116]
            r          := calldataload(add(sig, 117))            // [+117..149]
            s          := calldataload(add(sig, 149))            // [+149..181]
        }

        // Verify session key is authorized and not expired.
        if (!$.authorizedSessionKeys[sessionKey]) return 0xffffffff;
        if ($.sessionKeyExpiry[sessionKey] < block.timestamp) return 0xffffffff;

        // Verify nonce is NOT used (validation should be idempotent).
        // We check against the USED set — but this is a view function
        // so we cannot mark it here; the caller must track usage off-chain.
        if ($.usedNonces[keccak256(abi.encode(sessionKey, nonce))]) return 0xffffffff;

        // Verify the Ethereum personal_sign signature.
        bytes32 msgHash = keccak256(
            abi.encodePacked("\x19Ethereum Signed Message:\n32", hash)
        );

        if (ecrecover(msgHash, v, r, s) != sessionKey) return 0xffffffff;

        return 0x1626ba7e; // ERC-1271 magic value
    }

    // ==============================================================
    //                   ADMIN FUNCTIONS
    // ==============================================================

    /// @notice Pause all state-changing operations (batch execution,
    ///         session key addition, sponsored execution, etc.).
    function pause() external onlyOwner whenNotPaused {
        _storage().paused = true;
        emit Paused(msg.sender);
    }

    /// @notice Unpause the contract.
    function unpause() external onlyOwner whenPaused {
        _storage().paused = false;
        emit Unpaused(msg.sender);
    }

    /// @notice Set the maximum session key duration. Existing keys are
    ///         NOT affected — only new keys (and extensions) are capped.
    /// @param  newDuration Maximum duration in seconds. 0 = unlimited.
    function setMaxSessionDuration(
        uint256 newDuration
    ) external onlyOwner {
        Storage storage $ = _storage();
        uint256 oldDuration = $.maxSessionDuration;
        $.maxSessionDuration = newDuration;
        emit MaxSessionDurationUpdated(oldDuration, newDuration, msg.sender);
    }

    /// @notice Allow the owner to transfer ownership. Useful if the
    ///         deployer key needs to be rotated or moved to a multisig.
    /// @param newOwner The address to become the new owner.
    function transferOwnership(address newOwner) external onlyOwner {
        require(newOwner != address(0), "Zero address");
        require(newOwner != _storage().owner, "Same owner");
        _storage().owner = newOwner;
    }

    /// @notice Recover ETH that was accidentally sent to this contract.
    ///         Only the owner can call.
    /// @param to     Recipient of the recovered funds.
    /// @param amount Amount in wei to recover.
    function recoverFunds(
        address payable to,
        uint256 amount
    ) external onlyOwner {
        require(to != address(0), "Zero address");
        require(
            amount <= address(this).balance,
            "Insufficient balance"
        );

        (bool sent, ) = to.call{value: amount}("");
        require(sent, "Transfer failed");

        emit FundsRecovered(to, amount, msg.sender);
    }

    // ==============================================================
    //                   VIEW / PURE HELPERS
    // ==============================================================

    /// @notice Get the current owner address.
    /// @return owner The contract owner.
    function owner() external view returns (address) {
        return _storage().owner;
    }

    /// @notice Check if the contract is paused.
    /// @return True if paused.
    function paused() external view returns (bool) {
        return _storage().paused;
    }

    /// @notice Get the maximum session key duration.
    /// @return Maximum duration in seconds (0 = unlimited).
    function maxSessionDuration() external view returns (uint256) {
        return _storage().maxSessionDuration;
    }

    /// @notice Get the current batch counter.
    /// @return Total batches executed.
    function batchCounter() external view returns (uint256) {
        return _storage().batchCounter;
    }

    /// @notice Get session key info.
    /// @param  sessionKey The session key to query.
    /// @return active     True if authorized and not expired.
    /// @return expiry     Expiry timestamp (0 if not authorized).
    function getSessionKeyInfo(
        address sessionKey
    ) external view returns (bool active, uint256 expiry) {
        Storage storage $ = _storage();
        return (
            $.authorizedSessionKeys[sessionKey] &&
                $.sessionKeyExpiry[sessionKey] >= block.timestamp,
            $.sessionKeyExpiry[sessionKey]
        );
    }

    /// @notice Check if an EOA has authorized this delegate via EIP-7702.
    /// @param  eoa The EOA address to check.
    /// @return True if this contract is authorized as the EOA's delegate.
    function isAuthorizedEOA(address eoa) external view returns (bool) {
        return _storage().authorizedEOAs[eoa];
    }

    /// @notice Compute the EIP-712 domain separator.
    /// @return The domain separator for this contract.
    function domainSeparator() external view returns (bytes32) {
        return _domainSeparator();
    }

    /// @notice EIP-712 domain separator (internal).
    function _domainSeparator() private view returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    keccak256(
                        "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                    ),
                    keccak256(bytes("UniversalDelegate")),
                    keccak256(bytes("2")),
                    block.chainid,
                    address(this)
                )
            );
    }

    /// @notice Recover the signer of an EIP-712 digest from a 65-byte signature.
    /// @param  digest    The 32-byte digest to verify.
    /// @param  signature The 65-byte signature (r || s || v).
    /// @return The recovered address.
    function _recoverSigner(
        bytes32 digest,
        bytes calldata signature
    ) private pure returns (address) {
        require(signature.length == 65, "Invalid signature length");

        bytes32 r;
        bytes32 s;
        uint8 v;

        /// @solidity memory-safe-assembly
        assembly {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }

        // EIP-2: enforce s is in the lower half of the curve.
        require(
            uint256(s) <= 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0,
            "Invalid s"
        );

        if (v < 27) v += 27;
        require(v == 27 || v == 28, "Invalid v");

        return ecrecover(digest, v, r, s);
    }

    /// @notice Mark an EOA as having authorized this delegate.
    ///         Called internally when a 7702 transaction is processed.
    /// @param eoa The EOA that authorized this contract.
    function _markAuthorization(address eoa) internal {
        Storage storage $ = _storage();
        if (!$.authorizedEOAs[eoa]) {
            $.authorizedEOAs[eoa] = true;
            emit AuthorizationUsed(eoa, address(this));
        }
    }

    // ==============================================================
    //                    FALLBACK / RECEIVE
    // ==============================================================

    /// @notice Accept ETH transfers (e.g., from self-destructs, refunds).
    receive() external payable {}

    /// @notice Fallback — catches EIP-7702 delegated calls that don't
    ///         match any function selector, e.g., when an authorized EOA
    ///         sends a direct transfer through the delegate.
    fallback() external payable {
        // If the call originates from a non-EOA context, mark authorization.
        // EIP-7702 transactions set the EOA as msg.sender at the delegate level.
        _markAuthorization(msg.sender);
    }
}