// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract IceSheet_FHE is SepoliaConfig {
    struct EncryptedObservation {
        uint256 stationId;
        euint32 encryptedThickness;     // Encrypted ice thickness measurement
        euint32 encryptedVelocity;      // Encrypted ice flow velocity
        euint32 encryptedTemperature;   // Encrypted basal temperature
        euint32 encryptedElevation;     // Encrypted surface elevation
        uint256 timestamp;
    }
    
    struct DecryptedObservation {
        float thickness;
        float velocity;
        float temperature;
        float elevation;
        bool isRevealed;
    }

    uint256 public observationCount;
    mapping(uint256 => EncryptedObservation) public encryptedObservations;
    mapping(uint256 => DecryptedObservation) public decryptedObservations;
    
    mapping(string => euint32) private encryptedRegionStats;
    string[] private regionList;
    
    mapping(uint256 => uint256) private requestToObservationId;
    
    event ObservationSubmitted(uint256 indexed id, uint256 timestamp);
    event DecryptionRequested(uint256 indexed id);
    event ObservationDecrypted(uint256 indexed id);
    event StabilityAnalysisComplete(uint256 indexed regionId);
    
    modifier onlyResearchStation(uint256 stationId) {
        _;
    }
    
    function submitEncryptedObservation(
        euint32 encryptedThickness,
        euint32 encryptedVelocity,
        euint32 encryptedTemperature,
        euint32 encryptedElevation,
        string memory regionCode
    ) public {
        observationCount += 1;
        uint256 newId = observationCount;
        
        encryptedObservations[newId] = EncryptedObservation({
            stationId: newId,
            encryptedThickness: encryptedThickness,
            encryptedVelocity: encryptedVelocity,
            encryptedTemperature: encryptedTemperature,
            encryptedElevation: encryptedElevation,
            timestamp: block.timestamp
        });
        
        decryptedObservations[newId] = DecryptedObservation({
            thickness: 0,
            velocity: 0,
            temperature: 0,
            elevation: 0,
            isRevealed: false
        });
        
        if (!FHE.isInitialized(encryptedRegionStats[regionCode])) {
            encryptedRegionStats[regionCode] = FHE.asEuint32(0);
            regionList.push(regionCode);
        }
        
        emit ObservationSubmitted(newId, block.timestamp);
    }
    
    function requestObservationDecryption(uint256 observationId) public onlyResearchStation(encryptedObservations[observationId].stationId) {
        EncryptedObservation storage obs = encryptedObservations[observationId];
        require(!decryptedObservations[observationId].isRevealed, "Already decrypted");
        
        bytes32[] memory ciphertexts = new bytes32[](4);
        ciphertexts[0] = FHE.toBytes32(obs.encryptedThickness);
        ciphertexts[1] = FHE.toBytes32(obs.encryptedVelocity);
        ciphertexts[2] = FHE.toBytes32(obs.encryptedTemperature);
        ciphertexts[3] = FHE.toBytes32(obs.encryptedElevation);
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptObservation.selector);
        requestToObservationId[reqId] = observationId;
        
        emit DecryptionRequested(observationId);
    }
    
    function decryptObservation(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 observationId = requestToObservationId[requestId];
        require(observationId != 0, "Invalid request");
        
        EncryptedObservation storage eObs = encryptedObservations[observationId];
        DecryptedObservation storage dObs = decryptedObservations[observationId];
        require(!dObs.isRevealed, "Already decrypted");
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        
        float[] memory results = abi.decode(cleartexts, (float[]));
        
        dObs.thickness = results[0];
        dObs.velocity = results[1];
        dObs.temperature = results[2];
        dObs.elevation = results[3];
        dObs.isRevealed = true;
        
        emit ObservationDecrypted(observationId);
    }
    
    function calculateStabilityIndex(string memory regionCode) public returns (euint32) {
        require(FHE.isInitialized(encryptedRegionStats[regionCode]), "Region not found");
        
        euint32 stabilityIndex = FHE.div(
            encryptedRegionStats[regionCode],
            FHE.asEuint32(uint32(observationCount))
        );
        
        emit StabilityAnalysisComplete(bytes32ToUint(keccak256(abi.encodePacked(regionCode))));
        
        return stabilityIndex;
    }
    
    function getDecryptedObservation(uint256 observationId) public view returns (
        float thickness,
        float velocity,
        float temperature,
        float elevation,
        bool isRevealed
    ) {
        DecryptedObservation storage d = decryptedObservations[observationId];
        return (d.thickness, d.velocity, d.temperature, d.elevation, d.isRevealed);
    }
    
    function compareThicknessChange(
        euint32 thickness1,
        euint32 thickness2
    ) public pure returns (ebool) {
        return FHE.gt(thickness1, thickness2);
    }
    
    function checkCriticalThreshold(
        euint32 thickness,
        euint32 threshold
    ) public pure returns (ebool) {
        return FHE.lt(thickness, threshold);
    }
    
    function bytes32ToUint(bytes32 b) private pure returns (uint256) {
        return uint256(b);
    }
    
    function getRegionFromHash(uint256 hash) private view returns (string memory) {
        for (uint i = 0; i < regionList.length; i++) {
            if (bytes32ToUint(keccak256(abi.encodePacked(regionList[i]))) == hash) {
                return regionList[i];
            }
        }
        revert("Region not found");
    }
    
    function aggregateObservations(
        euint32[] memory thicknessValues
    ) public pure returns (euint32) {
        require(thicknessValues.length > 0, "No observations");
        
        euint32 sum = FHE.asEuint32(0);
        for (uint i = 0; i < thicknessValues.length; i++) {
            sum = FHE.add(sum, thicknessValues[i]);
        }
        
        return FHE.div(sum, FHE.asEuint32(uint32(thicknessValues.length)));
    }
    
    function predictSeaLevelImpact(
        euint32[] memory thicknessChanges
    ) public pure returns (euint32) {
        euint32 totalChange = FHE.asEuint32(0);
        for (uint i = 0; i < thicknessChanges.length; i++) {
            totalChange = FHE.add(totalChange, thicknessChanges[i]);
        }
        return FHE.mul(totalChange, FHE.asEuint32(100)); // Scaling factor
    }
}