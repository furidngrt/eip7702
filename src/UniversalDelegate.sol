// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title  UniversalDelegate — EIP-7702 Batch Executor
/// @notice Singleton delegate contract for EOAs authorized via EIP-7702.
///         Supports batch execution + session keys with EIP-712 signatures.
/// @author SUPERAGENT
/// @custom:version 3.0.0
contract UniversalDelegate {
    // ==============================================================
    //                          TYPES
    // ==============================================================

    struct Call {
        address target;
        uint256 value;
        bytes callData;
    }

    // ==============================================================
    //                     ERC-7201 STORAGE
    // ==============================================================

    // keccak256(abi.encode(uint256(keccak256("eip7702.universaldelegate.v3")) - 1)) & ~bytes32(uint256(0xff))
    bytes32 private constant NAMESPACE =
        0x6f8b2e5a9d3c47a1f82e6b09407d531c8e9a2f654d87b013c0e5291f48a73d00;

    struct Storage {
        address owner;
        bool paused;
        uint256 batchCounter;
        mapping(address => bool) authorizedSessionKeys;
        mapping(address => uint256) sessionKeyExpiry;
        mapping(bytes32 => bool) usedNonces;
    }

    function _s() private pure returns (Storage storage $) {
        assembly { $.slot := NAMESPACE }
    }

    // ==============================================================
    //                         EVENTS
    // ==============================================================

    event BatchExecuted(address indexed caller, uint256 batchId, bool success);
    event SessionKeyUpdated(address indexed key, bool added, uint256 expiry);

    // ==============================================================
    //                       MODIFIERS
    // ==============================================================

    modifier onlyOwner() {
        require(msg.sender == _s().owner, "!owner");
        _;
    }

    modifier whenNotPaused() {
        require(!_s().paused, "paused");
        _;
    }

    // ==============================================================
    //                      CONSTRUCTOR
    // ==============================================================

    constructor() {
        _s().owner = msg.sender;
    }

    // ==============================================================
    //                    BATCH EXECUTION
    // ==============================================================

    /// @notice Execute a batch of calls atomically. Reverts entirely if any call fails.
    /// @param calls Array of Call structs to execute.
    /// @return results Raw return data from each call.
    function executeBatch(
        Call[] calldata calls
    )
        external
        payable
        whenNotPaused
        returns (bytes[] memory results)
    {
        Storage storage $ = _s();
        uint256 len = calls.length;
        results = new bytes[](len);

        for (uint256 i; i < len; i++) {
            Call calldata c = calls[i];
            (bool ok, bytes memory data) = c.target.call{value: c.value}(c.callData);
            results[i] = data;

            if (!ok) {
                if (data.length >= 4) {
                    assembly {
                        let size := mload(data)
                        data := add(data, 0x04)
                        mstore(data, sub(size, 0x04))
                        revert(data, size)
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

    /// @notice Add a time-limited session key. Callable by owner or existing session key.
    function addSessionKey(address sessionKey, uint256 expiry) external whenNotPaused {
        Storage storage $ = _s();
        require(msg.sender == $.owner || $.authorizedSessionKeys[msg.sender], "Unauthorized");
        require(sessionKey != address(0), "Zero address");
        require(!$.authorizedSessionKeys[sessionKey], "Already authorized");
        require(expiry > block.timestamp, "Expiry in past");

        $.authorizedSessionKeys[sessionKey] = true;
        $.sessionKeyExpiry[sessionKey] = expiry;

        emit SessionKeyUpdated(sessionKey, true, expiry);
    }

    /// @notice Revoke a session key. Owner-only.
    function revokeSessionKey(address sessionKey) external onlyOwner whenNotPaused {
        Storage storage $ = _s();
        require($.authorizedSessionKeys[sessionKey], "Not authorized");

        $.authorizedSessionKeys[sessionKey] = false;
        delete $.sessionKeyExpiry[sessionKey];

        emit SessionKeyUpdated(sessionKey, false, 0);
    }

    // ==============================================================
    //              SESSION KEY EXECUTION (EIP-712)
    // ==============================================================

    /// @notice Execute calls authorized by a session key via EIP-712 signature.
    ///
    /// Domain: name="UniversalDelegate", version="3", verifyingContract=address(this)
    /// Struct:  SessionKeyPayload(address sessionKey,uint256 nonce,bytes32 callsHash)
    function executeWithSessionKey(
        address sessionKey,
        uint256 nonce,
        Call[] calldata calls,
        bytes calldata signature
    ) external whenNotPaused {
        Storage storage $ = _s();

        require($.authorizedSessionKeys[sessionKey], "Session key not authorized");
        require($.sessionKeyExpiry[sessionKey] >= block.timestamp, "Session key expired");

        bytes32 nonceHash = keccak256(abi.encode(sessionKey, nonce));
        require(!$.usedNonces[nonceHash], "Nonce used");
        $.usedNonces[nonceHash] = true;

        // EIP-712 digest
        bytes32 structHash = keccak256(abi.encode(
            keccak256("SessionKeyPayload(address sessionKey,uint256 nonce,bytes32 callsHash)"),
            sessionKey, nonce, keccak256(abi.encode(calls))
        ));

        bytes32 domainSep = keccak256(abi.encode(
            keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
            keccak256(bytes("UniversalDelegate")),
            keccak256(bytes("3")),
            block.chainid,
            address(this)
        ));

        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSep, structHash));
        require(_recover(digest, signature) == sessionKey, "Invalid signature");

        this.executeBatch(calls);
    }

    // ==============================================================
    //                   ADMIN FUNCTIONS
    // ==============================================================

    function pause() external onlyOwner whenNotPaused {
        _s().paused = true;
    }

    function unpause() external onlyOwner {
        require(_s().paused, "!paused");
        _s().paused = false;
    }

    // ==============================================================
    //                   VIEW HELPERS
    // ==============================================================

    function owner() external view returns (address) {
        return _s().owner;
    }

    function paused() external view returns (bool) {
        return _s().paused;
    }

    /// @notice Get session key info. Returns (active, expiry).
    function getSessionKeyInfo(address sessionKey) external view returns (bool, uint256) {
        Storage storage $ = _s();
        return (
            $.authorizedSessionKeys[sessionKey] && $.sessionKeyExpiry[sessionKey] >= block.timestamp,
            $.sessionKeyExpiry[sessionKey]
        );
    }

    /// @notice Check if a nonce has been used (anti-replay).
    function isNonceUsed(address sessionKey, uint256 nonce) external view returns (bool) {
        return _s().usedNonces[keccak256(abi.encode(sessionKey, nonce))];
    }

    function batchCounter() external view returns (uint256) {
        return _s().batchCounter;
    }

    // ==============================================================
    //                   SIGNATURE RECOVERY
    // ==============================================================

    function _recover(bytes32 digest, bytes calldata signature) private pure returns (address) {
        require(signature.length == 65, "Invalid sig length");

        bytes32 r;
        bytes32 s;
        uint8 v;

        assembly {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }

        require(uint256(s) <= 0x7FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF5D576E7357A4501DDFE92F46681B20A0, "Invalid s");
        if (v < 27) v += 27;
        require(v == 27 || v == 28, "Invalid v");

        return ecrecover(digest, v, r, s);
    }

    // ==============================================================
    //                    RECEIVE
    // ==============================================================

    receive() external payable {}
}
