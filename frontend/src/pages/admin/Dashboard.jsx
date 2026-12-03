// frontend/src/pages/admin/Dashboard.jsx
import React, { useState, useEffect } from 'react';
import { 
  getAdminDashboard, 
  getPatientsList, 
  getRevenueList, 
  getCompletedTests, 
  getPendingTests, 
  getTotalTests 
} from '../../api/admin';
import { FaUsers, FaMoneyBillWave, FaCheckCircle, FaClock, FaFlask } from 'react-icons/fa';
import './Dashboard.css';

const Dashboard = () => {
  const [filter, setFilter] = useState('all');
  const [stats, setStats] = useState({});
  const [loading, setLoading] = useState(true);
  const [selectedCard, setSelectedCard] = useState(null);
  const [detailData, setDetailData] = useState([]);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    getAdminDashboard(filter)
      .then(res => {
        setStats(res.data);
        setLoading(false);
      })
      .catch(err => {
        console.error('Failed to load dashboard', err);
        setLoading(false);
      });
  }, [filter]);

  const cards = [
    { 
      key: 'patients', 
      label: 'Patients', 
      icon: FaUsers, 
      color: '#4f46e5',
      value: stats.total_patients || 0,
      fetch: () => getPatientsList(filter)
    },
    { 
      key: 'revenue', 
      label: 'Revenue', 
      icon: FaMoneyBillWave, 
      color: '#10b981',
      value: `₹${(stats.total_revenue || 0).toLocaleString()}`,
      fetch: () => getRevenueList(filter)
    },
    { 
      key: 'completed', 
      label: 'Completed Tests', 
      icon: FaCheckCircle, 
      color: '#0ea5e9',
      value: stats.total_completed_tests || 0,
      fetch: () => getCompletedTests(filter)
    },
    { 
      key: 'pending', 
      label: 'Pending Tests', 
      icon: FaClock, 
      color: '#f59e0b',
      value: stats.total_pending_tests || 0,
      fetch: () => getPendingTests(filter)
    },
    { 
      key: 'total', 
      label: 'Total Tests', 
      icon: FaFlask, 
      color: '#8b5cf6',
      value: stats.total_tests || 0,
      fetch: () => getTotalTests(filter)
    },
  ];

  const handleCardClick = async (card) => {
    if (selectedCard === card.key) {
      setSelectedCard(null);
      setDetailData([]);
      return;
    }
    setSelectedCard(card.key);
    setDetailLoading(true);
    try {
      const res = await card.fetch();
      setDetailData(res.data);
    } catch (err) {
      alert('Failed to load details');
    } finally {
      setDetailLoading(false);
    }
  };

  if (loading) return <div className="loading">Loading dashboard...</div>;

  const getColumns = (data) => {
    if (!data || data.length === 0) return [];
    return Object.keys(data[0]);
  };

  return (
    <div className="admin-dashboard">
      <div className="dashboard-header">
        <h1>Admin Dashboard</h1>
        <div className="filter-toggle">
          <button 
            className={filter === 'today' ? 'active' : ''} 
            onClick={() => setFilter('today')}
          >
            Today
          </button>
          <button 
            className={filter === 'all' ? 'active' : ''} 
            onClick={() => setFilter('all')}
          >
            All
          </button>
        </div>
      </div>

      <div className="stats-grid">
        {cards.map(card => (
          <div 
            key={card.key}
            className={`stat-card ${selectedCard === card.key ? 'selected' : ''}`}
            style={{ borderLeftColor: card.color }}
            onClick={() => handleCardClick(card)}
          >
            <div className="stat-icon-wrapper" style={{ backgroundColor: card.color + '20', color: card.color }}>
              <card.icon className="stat-icon" />
            </div>
            <span className="stat-label">{card.label}</span>
            <span className="stat-value">{card.value}</span>
          </div>
        ))}
      </div>

      {selectedCard && (
        <div className="detail-section">
          <h3>{cards.find(c => c.key === selectedCard).label} Details</h3>
          {detailLoading ? (
            <div>Loading...</div>
          ) : (
            <div className="detail-table-wrapper">
              {detailData.length === 0 ? (
                <p>No records found.</p>
              ) : (
                <table className="detail-table">
                  <thead>
                    <tr>
                      {getColumns(detailData).map(key => (
                        <th key={key}>{key.replace(/_/g, ' ').toUpperCase()}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {detailData.map((item, idx) => (
                      <tr key={idx}>
                        {getColumns(detailData).map((key, i) => (
                          <td key={i}>
                            {item[key] !== null && item[key] !== undefined ? String(item[key]) : '-'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default Dashboard;