import React, { useState, useEffect } from 'react';
import { 
  getTests, 
  createTest, 
  updateTest, 
  deleteTest, 
  permanentlyDeleteTest, // <--- Imported from your API file
  getLaboratories 
} from '../../../api/admin';
import './TestCatalog.css';

const TestCatalog = () => {
  const [tests, setTests] = useState([]);
  const [labs, setLabs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({
    test_name: '',
    test_code: '',
    rate: '',
    lab_id: '',
    description: '',
    parameters: [],
    is_active: true,
  });

  const [paramName, setParamName] = useState('');
  const [paramUnit, setParamUnit] = useState('');
  const [paramRefRange, setParamRefRange] = useState('');
  const [paramResultType, setParamResultType] = useState('text');

  const loadData = async () => {
    try {
      const [testsRes, labsRes] = await Promise.all([getTests(), getLaboratories()]);
      setTests(testsRes.data || []);
      setLabs(labsRes.data || []);
    } catch (err) {
      console.error('Failed to load data:', err);
      alert('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleAddParameter = (e) => {
    if (e) e.preventDefault();
    if (!paramName.trim()) {
      alert('Parameter name is required');
      return;
    }
    const newParam = {
      name: paramName.trim(),
      unit: paramUnit.trim() || null,
      reference_range: paramRefRange.trim() || null,
      result_type: paramResultType || 'text',
    };
    setForm((prev) => ({
      ...prev,
      parameters: [...prev.parameters, newParam],
    }));
    setParamName('');
    setParamUnit('');
    setParamRefRange('');
    setParamResultType('text');
  };

  const handleRemoveParameter = (index) => {
    setForm((prev) => ({
      ...prev,
      parameters: prev.parameters.filter((_, i) => i !== index),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (form.parameters.length === 0) {
       if (!window.confirm("No parameters added. Save test anyway?")) return;
    }

    try {
      const payload = {
        ...form,
        rate: parseFloat(form.rate),
        parameters: form.parameters, 
      };
      
      if (editingId) {
        await updateTest(editingId, payload);
      } else {
        await createTest(payload);
      }
      resetForm();
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Operation failed');
    }
  };

  const resetForm = () => {
    setForm({
      test_name: '',
      test_code: '',
      rate: '',
      lab_id: '',
      description: '',
      parameters: [],
      is_active: true,
    });
    setEditingId(null);
    setParamName('');
    setParamUnit('');
    setParamRefRange('');
    setParamResultType('text');
  };

  const parseParameters = (params) => {
    if (!params) return [];
    let parsed = params;
    while (typeof parsed === 'string') {
      try {
        parsed = JSON.parse(parsed);
      } catch (e) {
        return [];
      }
    }
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p) => p && typeof p === 'object')
      .map((p, idx) => ({
        name: p.name || p.label || p.param_name || `Parameter ${idx + 1}`,
        unit: p.unit || p.units || null,
        reference_range: p.reference_range || p.ref || p.reference || null,
        result_type: p.result_type || p.type || 'text',
      }));
  };

  const handleEdit = (test) => {
    let safeParams = parseParameters(test.parameters);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    setEditingId(test.id);
    setForm({
      test_name: test.test_name || '',
      test_code: test.test_code || '',
      rate: test.rate !== undefined && test.rate !== null ? String(test.rate) : '',
      lab_id: test.lab_id || '',
      description: test.description || '',
      parameters: safeParams,
      is_active: test.is_active !== undefined ? test.is_active : true,
    });
  };

  // ---- Toggle Status (Activate / Deactivate) ----
  const toggleStatus = async (test) => {
    const newStatus = !test.is_active;
    const action = newStatus ? 'Activate' : 'Deactivate';
    
    if (!window.confirm(`Are you sure you want to ${action} "${test.test_name}"?`)) return;
    
    try {
      const payload = {
        test_name: test.test_name,
        test_code: test.test_code,
        rate: test.rate,
        lab_id: test.lab_id,
        description: test.description,
        parameters: parseParameters(test.parameters),
        is_active: newStatus
      };
      
      await updateTest(test.id, payload);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || `Failed to ${action} test`);
    }
  };

  // ---- Permanent Delete ----
  const handlePermanentDelete = async (id) => {
    if (!window.confirm('⚠️ WARNING: This will permanently delete the test. This cannot be undone. Are you sure?')) return;
    try {
      await permanentlyDeleteTest(id);
      loadData();
    } catch (err) {
      alert(err.response?.data?.message || 'Permanent deletion failed');
    }
  };

  if (loading) return <div>Loading...</div>;

  return (
    <div>
      <h2>Test Catalog Management</h2>

      <form onSubmit={handleSubmit} className="admin-form">
        <input
          name="test_name"
          placeholder="Test Name*"
          value={form.test_name}
          onChange={handleChange}
          required
        />
        <input
          name="test_code"
          placeholder="Test Code"
          value={form.test_code}
          onChange={handleChange}
        />
        <input
          name="rate"
          placeholder="Rate (₹)*"
          type="number"
          step="0.01"
          value={form.rate}
          onChange={handleChange}
          required
        />
        <select name="lab_id" value={form.lab_id} onChange={handleChange} required>
          <option value="">Select Lab</option>
          {labs.map((lab) => (
            <option key={lab.id} value={lab.id}>
              {lab.lab_name}
            </option>
          ))}
        </select>
        <textarea
          name="description"
          placeholder="Description"
          value={form.description}
          onChange={handleChange}
        />

        {/* Dynamic Parameters */}
        <div className="parameters-section">
          <h4>Test Parameters</h4>
          <div className="parameter-input-row">
            <input
              placeholder="Parameter Name*"
              value={paramName}
              onChange={(e) => setParamName(e.target.value)}
            />
            <input
              placeholder="Unit"
              value={paramUnit}
              onChange={(e) => setParamUnit(e.target.value)}
            />
            <input
              placeholder="Reference Range"
              value={paramRefRange}
              onChange={(e) => setParamRefRange(e.target.value)}
            />
            <select
              value={paramResultType}
              onChange={(e) => setParamResultType(e.target.value)}
            >
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="select">Select</option>
            </select>
            <button type="button" onClick={handleAddParameter}>
              + Add
            </button>
          </div>
          {form.parameters.length > 0 && (
            <ul className="parameters-list">
              {form.parameters.map((param, idx) => (
                <li key={`${param.name}-${idx}`}>
                  <strong>{param.name}</strong>
                  {param.unit && ` (${param.unit})`}
                  {param.reference_range && ` - Range: ${param.reference_range}`}
                  {param.result_type && ` - Type: ${param.result_type}`}
                  <button type="button" onClick={() => handleRemoveParameter(idx)}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <label>
          <input
            type="checkbox"
            name="is_active"
            checked={form.is_active}
            onChange={handleChange}
          />
          Active
        </label>
        <button type="submit">{editingId ? 'Update' : 'Add'} Test</button>
        {editingId && (
          <button type="button" onClick={resetForm}>
            Cancel
          </button>
        )}
      </form>

      {/* Available Tests Table */}
      <h3>Available Tests</h3>
      <table className="admin-table">
        <thead>
          <tr>
            <th>Test Name</th>
            <th>Test Code</th>
            <th>Price (₹)</th>
            <th>Parameters</th>
            <th>Status</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {tests.map((test) => {
            const paramCount = parseParameters(test.parameters).length;
            return (
              <tr key={test.id} style={{ opacity: test.is_active ? 1 : 0.6 }}>
                <td>{test.test_name}</td>
                <td>{test.test_code || '-'}</td>
                <td>₹{test.rate}</td>
                <td>{paramCount}</td>
                <td>
                  {test.is_active ? (
                    <span style={{ color: 'green', fontWeight: 'bold' }}>Active</span>
                  ) : (
                    <span style={{ color: 'red', fontWeight: 'bold' }}>Inactive</span>
                  )}
                </td>
                <td style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button onClick={() => handleEdit(test)}>Edit</button>
                  
                  {/* Toggle Status Button */}
                  {test.is_active ? (
                    <button 
                      onClick={() => toggleStatus(test)} 
                      style={{ background: '#f59e0b', color: 'white', border: 'none', borderRadius: '4px', padding: '4px 8px', cursor: 'pointer' }}
                    >
                      Deactivate
                    </button>
                  ) : (
                    <button 
                      onClick={() => toggleStatus(test)} 
                      style={{ background: '#10b981', color: 'white', border: 'none', borderRadius: '4px', padding: '4px 8px', cursor: 'pointer' }}
                    >
                      Activate
                    </button>
                  )}

                  {/* Delete Button */}
                  <button 
                    onClick={() => handlePermanentDelete(test.id)} 
                    style={{ background: '#ef4444', color: 'white', border: 'none', borderRadius: '4px', padding: '4px 8px', cursor: 'pointer' }}
                    title="Delete Permanently"
                  >
                    🗑️
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export default TestCatalog;