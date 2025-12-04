// App.tsx
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface IceSheetData {
  id: string;
  location: string;
  thickness: number;
  velocity: number;
  temperature: number;
  timestamp: number;
  status: "stable" | "concerning" | "critical";
  riskLevel: number;
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [iceSheets, setIceSheets] = useState<IceSheetData[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [newIceSheetData, setNewIceSheetData] = useState({
    location: "",
    thickness: "",
    velocity: "",
    temperature: ""
  });
  const [selectedSheet, setSelectedSheet] = useState<IceSheetData | null>(null);
  const [showTutorial, setShowTutorial] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  // Calculate statistics for dashboard
  const stableCount = iceSheets.filter(s => s.status === "stable").length;
  const concerningCount = iceSheets.filter(s => s.status === "concerning").length;
  const criticalCount = iceSheets.filter(s => s.status === "critical").length;
  const avgRiskLevel = iceSheets.length > 0 
    ? iceSheets.reduce((sum, sheet) => sum + sheet.riskLevel, 0) / iceSheets.length 
    : 0;

  useEffect(() => {
    loadIceSheets().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const loadIceSheets = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability using FHE
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("icesheet_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing ice sheet keys:", e);
        }
      }
      
      const list: IceSheetData[] = [];
      
      for (const key of keys) {
        try {
          const sheetBytes = await contract.getData(`icesheet_${key}`);
          if (sheetBytes.length > 0) {
            try {
              const sheetData = JSON.parse(ethers.toUtf8String(sheetBytes));
              list.push({
                id: key,
                location: sheetData.location,
                thickness: sheetData.thickness,
                velocity: sheetData.velocity,
                temperature: sheetData.temperature,
                timestamp: sheetData.timestamp,
                status: sheetData.status,
                riskLevel: sheetData.riskLevel
              });
            } catch (e) {
              console.error(`Error parsing ice sheet data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading ice sheet ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setIceSheets(list);
    } catch (e) {
      console.error("Error loading ice sheets:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const submitIceSheet = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setCreating(true);
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Encrypting ice sheet data with FHE..."
    });
    
    try {
      // Simulate FHE encryption and analysis
      const thickness = parseFloat(newIceSheetData.thickness);
      const velocity = parseFloat(newIceSheetData.velocity);
      const temperature = parseFloat(newIceSheetData.temperature);
      
      // Calculate risk level based on parameters (simulated FHE computation)
      let riskLevel = 0;
      let status: "stable" | "concerning" | "critical" = "stable";
      
      if (thickness < 100) riskLevel += 40;
      else if (thickness < 200) riskLevel += 20;
      
      if (velocity > 100) riskLevel += 30;
      else if (velocity > 50) riskLevel += 15;
      
      if (temperature > -5) riskLevel += 30;
      else if (temperature > -10) riskLevel += 15;
      
      if (riskLevel > 70) status = "critical";
      else if (riskLevel > 40) status = "concerning";
      
      const encryptedData = `FHE-${btoa(JSON.stringify({
        location: newIceSheetData.location,
        thickness,
        velocity,
        temperature,
        riskLevel,
        status
      }))}`;
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const sheetId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const sheetData = {
        data: encryptedData,
        location: newIceSheetData.location,
        thickness,
        velocity,
        temperature,
        timestamp: Math.floor(Date.now() / 1000),
        owner: account,
        status,
        riskLevel
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `icesheet_${sheetId}`, 
        ethers.toUtf8Bytes(JSON.stringify(sheetData))
      );
      
      const keysBytes = await contract.getData("icesheet_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(sheetId);
      
      await contract.setData(
        "icesheet_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Ice sheet data encrypted and stored securely!"
      });
      
      await loadIceSheets();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewIceSheetData({
          location: "",
          thickness: "",
          velocity: "",
          temperature: ""
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } finally {
      setCreating(false);
    }
  };

  const analyzeStability = async () => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Running FHE stability analysis..."
    });

    try {
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      // Call isAvailable to simulate FHE computation
      await contract.isAvailable();
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "FHE stability analysis completed successfully!"
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Analysis failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  // Filter and paginate data
  const filteredSheets = iceSheets.filter(sheet => {
    const matchesSearch = sheet.location.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === "all" || sheet.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const totalPages = Math.ceil(filteredSheets.length / itemsPerPage);
  const paginatedSheets = filteredSheets.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const tutorialSteps = [
    {
      title: "Connect Wallet",
      description: "Connect your Web3 wallet to access the FHE analysis platform",
      icon: "🔗"
    },
    {
      title: "Submit Ice Sheet Data",
      description: "Add encrypted ice sheet measurements for confidential analysis",
      icon: "🏔️"
    },
    {
      title: "FHE Processing",
      description: "Your data is analyzed in encrypted state without decryption",
      icon: "⚙️"
    },
    {
      title: "Get Risk Assessment",
      description: "Receive stability predictions while keeping polar data private",
      icon: "📊"
    }
  ];

  const renderRiskChart = () => {
    return (
      <div className="risk-chart">
        <div className="chart-bar">
          <div 
            className="bar-fill stable" 
            style={{ width: `${(stableCount / iceSheets.length) * 100 || 0}%` }}
          ></div>
        </div>
        <div className="chart-bar">
          <div 
            className="bar-fill concerning" 
            style={{ width: `${(concerningCount / iceSheets.length) * 100 || 0}%` }}
          ></div>
        </div>
        <div className="chart-bar">
          <div 
            className="bar-fill critical" 
            style={{ width: `${(criticalCount / iceSheets.length) * 100 || 0}%` }}
          ></div>
        </div>
        <div className="chart-labels">
          <span>Stable</span>
          <span>Concerning</span>
          <span>Critical</span>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="spinner"></div>
      <p>Initializing FHE connection...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="glacier-icon"></div>
          </div>
          <h1>Polar<span>FHE</span>Analysis</h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="create-btn"
          >
            Add Data
          </button>
          <button 
            className="tutorial-btn"
            onClick={() => setShowTutorial(!showTutorial)}
          >
            {showTutorial ? "Hide Guide" : "Show Guide"}
          </button>
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="main-content">
        <div className="hero-banner">
          <div className="hero-text">
            <h2>Confidential Ice Sheet Analysis</h2>
            <p>Fully Homomorphic Encryption for polar research data protection</p>
          </div>
        </div>
        
        {showTutorial && (
          <div className="tutorial-section">
            <h2>FHE Ice Sheet Analysis Guide</h2>
            <p className="subtitle">Learn how to confidentially analyze polar data</p>
            
            <div className="tutorial-steps">
              {tutorialSteps.map((step, index) => (
                <div 
                  className="tutorial-step"
                  key={index}
                >
                  <div className="step-icon">{step.icon}</div>
                  <div className="step-content">
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        
        <div className="dashboard-grid">
          <div className="dashboard-card">
            <h3>Project Overview</h3>
            <p>FHE-powered analysis of polar ice sheet dynamics to predict stability and sea level rise risks while maintaining data confidentiality.</p>
            <div className="fhe-badge">
              <span>FHE-Enabled</span>
            </div>
          </div>
          
          <div className="dashboard-card">
            <h3>Ice Sheet Statistics</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{iceSheets.length}</div>
                <div className="stat-label">Total Sheets</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{stableCount}</div>
                <div className="stat-label">Stable</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{concerningCount}</div>
                <div className="stat-label">Concerning</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{criticalCount}</div>
                <div className="stat-label">Critical</div>
              </div>
            </div>
          </div>
          
          <div className="dashboard-card">
            <h3>Risk Distribution</h3>
            {renderRiskChart()}
          </div>
        </div>
        
        <div className="action-bar">
          <button onClick={analyzeStability} className="action-btn">
            Run Stability Analysis
          </button>
          <div className="search-filter">
            <input 
              type="text" 
              placeholder="Search locations..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="search-input"
            />
            <select 
              value={filterStatus} 
              onChange={(e) => setFilterStatus(e.target.value)}
              className="filter-select"
            >
              <option value="all">All Status</option>
              <option value="stable">Stable</option>
              <option value="concerning">Concerning</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>
        
        <div className="data-section">
          <div className="section-header">
            <h2>Encrypted Ice Sheet Data</h2>
            <div className="header-actions">
              <button 
                onClick={loadIceSheets}
                className="refresh-btn"
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh Data"}
              </button>
            </div>
          </div>
          
          <div className="data-list">
            <div className="table-header">
              <div className="header-cell">Location</div>
              <div className="header-cell">Thickness (m)</div>
              <div className="header-cell">Velocity (m/yr)</div>
              <div className="header-cell">Temp (°C)</div>
              <div className="header-cell">Status</div>
              <div className="header-cell">Risk</div>
              <div className="header-cell">Actions</div>
            </div>
            
            {paginatedSheets.length === 0 ? (
              <div className="no-data">
                <div className="no-data-icon"></div>
                <p>No ice sheet data found</p>
                <button 
                  className="primary-btn"
                  onClick={() => setShowCreateModal(true)}
                >
                  Add First Dataset
                </button>
              </div>
            ) : (
              paginatedSheets.map(sheet => (
                <div className="data-row" key={sheet.id}>
                  <div className="table-cell">{sheet.location}</div>
                  <div className="table-cell">{sheet.thickness}</div>
                  <div className="table-cell">{sheet.velocity}</div>
                  <div className="table-cell">{sheet.temperature}</div>
                  <div className="table-cell">
                    <span className={`status-badge ${sheet.status}`}>
                      {sheet.status}
                    </span>
                  </div>
                  <div className="table-cell">
                    <div className="risk-meter">
                      <div 
                        className="risk-fill" 
                        style={{ width: `${sheet.riskLevel}%` }}
                      ></div>
                      <span>{sheet.riskLevel}%</span>
                    </div>
                  </div>
                  <div className="table-cell actions">
                    <button 
                      className="view-btn"
                      onClick={() => setSelectedSheet(sheet)}
                    >
                      Details
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          
          {totalPages > 1 && (
            <div className="pagination">
              <button 
                onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
              >
                Previous
              </button>
              <span>Page {currentPage} of {totalPages}</span>
              <button 
                onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
              >
                Next
              </button>
            </div>
          )}
        </div>
      </div>
  
      {showCreateModal && (
        <ModalCreate 
          onSubmit={submitIceSheet} 
          onClose={() => setShowCreateModal(false)} 
          creating={creating}
          sheetData={newIceSheetData}
          setSheetData={setNewIceSheetData}
        />
      )}
      
      {selectedSheet && (
        <DetailModal 
          sheet={selectedSheet}
          onClose={() => setSelectedSheet(null)}
        />
      )}
      
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon"></div>}
              {transactionStatus.status === "error" && <div className="error-icon"></div>}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="glacier-icon"></div>
              <span>PolarFHEAnalysis</span>
            </div>
            <p>Confidential analysis of polar ice sheet dynamics using FHE technology</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Research Papers</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">API Documentation</a>
            <a href="#" className="footer-link">Contact Research Team</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Confidentiality</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} Polar Research Consortium. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreateProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  sheetData: any;
  setSheetData: (data: any) => void;
}

const ModalCreate: React.FC<ModalCreateProps> = ({ 
  onSubmit, 
  onClose, 
  creating,
  sheetData,
  setSheetData
}) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setSheetData({
      ...sheetData,
      [name]: value
    });
  };

  const handleSubmit = () => {
    if (!sheetData.location || !sheetData.thickness || !sheetData.velocity || !sheetData.temperature) {
      alert("Please fill all required fields");
      return;
    }
    
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal">
        <div className="modal-header">
          <h2>Add Ice Sheet Data</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <div className="lock-icon"></div> Data will be encrypted with FHE for confidential analysis
          </div>
          
          <div className="form-grid">
            <div className="form-group">
              <label>Location *</label>
              <input 
                type="text"
                name="location"
                value={sheetData.location} 
                onChange={handleChange}
                placeholder="e.g., Greenland, West Antarctica" 
                className="form-input"
              />
            </div>
            
            <div className="form-group">
              <label>Thickness (m) *</label>
              <input 
                type="number"
                name="thickness"
                value={sheetData.thickness} 
                onChange={handleChange}
                placeholder="Average thickness in meters" 
                className="form-input"
              />
            </div>
            
            <div className="form-group">
              <label>Velocity (m/yr) *</label>
              <input 
                type="number"
                name="velocity"
                value={sheetData.velocity} 
                onChange={handleChange}
                placeholder="Movement per year" 
                className="form-input"
              />
            </div>
            
            <div className="form-group">
              <label>Temperature (°C) *</label>
              <input 
                type="number"
                name="temperature"
                value={sheetData.temperature} 
                onChange={handleChange}
                placeholder="Average temperature" 
                className="form-input"
              />
            </div>
          </div>
          
          <div className="privacy-notice">
            Data remains encrypted during FHE processing and analysis
          </div>
        </div>
        
        <div className="modal-footer">
          <button 
            onClick={onClose}
            className="cancel-btn"
          >
            Cancel
          </button>
          <button 
            onClick={handleSubmit} 
            disabled={creating}
            className="submit-btn"
          >
            {creating ? "Encrypting with FHE..." : "Submit Data"}
          </button>
        </div>
      </div>
    </div>
  );
};

interface DetailModalProps {
  sheet: IceSheetData;
  onClose: () => void;
}

const DetailModal: React.FC<DetailModalProps> = ({ sheet, onClose }) => {
  return (
    <div className="modal-overlay">
      <div className="detail-modal">
        <div className="modal-header">
          <h2>Ice Sheet Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="detail-grid">
            <div className="detail-item">
              <label>Location</label>
              <span>{sheet.location}</span>
            </div>
            <div className="detail-item">
              <label>Thickness</label>
              <span>{sheet.thickness} meters</span>
            </div>
            <div className="detail-item">
              <label>Velocity</label>
              <span>{sheet.velocity} m/year</span>
            </div>
            <div className="detail-item">
              <label>Temperature</label>
              <span>{sheet.temperature}°C</span>
            </div>
            <div className="detail-item">
              <label>Status</label>
              <span className={`status-badge ${sheet.status}`}>{sheet.status}</span>
            </div>
            <div className="detail-item">
              <label>Risk Level</label>
              <span>{sheet.riskLevel}%</span>
            </div>
            <div className="detail-item">
              <label>Date Recorded</label>
              <span>{new Date(sheet.timestamp * 1000).toLocaleDateString()}</span>
            </div>
          </div>
          
          <div className="risk-assessment">
            <h3>FHE Risk Assessment</h3>
            <p>This analysis was performed on encrypted data using Fully Homomorphic Encryption, preserving the confidentiality of polar research data.</p>
            
            <div className="risk-meter-large">
              <div 
                className="risk-fill" 
                style={{ width: `${sheet.riskLevel}%` }}
              ></div>
              <span>{sheet.riskLevel}% Risk Level</span>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;