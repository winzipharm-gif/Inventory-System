import React, { useState, useMemo, useCallback } from 'react';
import { useInventory } from '../context/InventoryContext';
import { useAuth } from '../hooks/useAuth';
import { useSearchParams } from 'react-router-dom';
import {
    Plus, Edit2, Trash2, Search, SlidersHorizontal, Download, Upload, Tag,
    AlertTriangle, CheckCircle, X, PackagePlus, PenLine, DollarSign
} from 'lucide-react';
import AddEditProductModal from '../components/AddEditProductModal';
import ManageMetadataModal from '../components/ManageMetadataModal';

const Inventory = () => {
    const { inventory, deleteProduct, categories, exportToExcel, importFromExcel, downloadImportTemplate, addProduct, updateProduct } = useInventory();
    const { isAdmin } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCategory, setSelectedCategory] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isMetaModalOpen, setIsMetaModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState(null);

    // ─── Low-stock filter from dashboard ───
    const lowStockFilter = searchParams.get('filter') === 'low-stock';

    const clearLowStockFilter = useCallback(() => {
        setSearchParams(prev => {
            const next = new URLSearchParams(prev);
            next.delete('filter');
            return next;
        }, { replace: true });
    }, [setSearchParams]);

    // ─── Staging state for new entries and edits ───
    const [stagedNewEntries, setStagedNewEntries] = useState([]);   // Array of new products not yet committed
    const [stagedEdits, setStagedEdits] = useState({});             // Map of id -> edited product data

    const nameCounts = useMemo(() => {
        return inventory.reduce((acc, item) => {
            const nameKey = (item.name || '').toLowerCase();
            acc[nameKey] = (acc[nameKey] || 0) + 1;
            return acc;
        }, {});
    }, [inventory]);

    // ─── Build the display list: committed inventory + staged edits overlayed ───
    const displayInventory = useMemo(() => {
        return inventory.map(item => {
            if (stagedEdits[item.id]) {
                return { ...item, ...stagedEdits[item.id], _isEdited: true };
            }
            return item;
        });
    }, [inventory, stagedEdits]);

    const filteredInventory = useMemo(() => {
        let list = displayInventory;

        // Apply low-stock filter from dashboard
        if (lowStockFilter) {
            list = list.filter(item => item.stock <= item.minStock);
        }

        return list.filter(item => {
            const matchesSearch = item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                item.genericName.toLowerCase().includes(searchTerm.toLowerCase());
            const matchesCategory = selectedCategory === '' || item.category === selectedCategory;
            return matchesSearch && matchesCategory;
        });
    }, [displayInventory, searchTerm, selectedCategory, lowStockFilter]);

    // ─── Calculate staged values ───
    const stagedNewEntriesValue = useMemo(() => {
        return stagedNewEntries.reduce((acc, item) => acc + (Number(item.price) * Number(item.stock)), 0);
    }, [stagedNewEntries]);

    const stagedEditsValue = useMemo(() => {
        return Object.values(stagedEdits).reduce((acc, item) => {
            const original = inventory.find(i => i.id === item.id);
            if (!original) return acc;
            const newVal = Number(item.price ?? original.price) * Number(item.stock ?? original.stock);
            const oldVal = Number(original.price) * Number(original.stock);
            return acc + (newVal - oldVal);
        }, 0);
    }, [stagedEdits, inventory]);

    const committedTotalValue = useMemo(() => {
        return inventory.reduce((acc, item) => acc + (item.price * item.stock), 0);
    }, [inventory]);

    const hasStagedChanges = stagedNewEntries.length > 0 || Object.keys(stagedEdits).length > 0;

    // ─── Modal handlers ───
    const handleEdit = (product) => {
        setEditingProduct(product);
        setIsModalOpen(true);
    };

    const handleAdd = () => {
        setEditingProduct(null);
        setIsModalOpen(true);
    };

    // ─── Intercept modal close: stage instead of direct save ───
    const handleModalSave = (productData, isEditing, originalProduct) => {
        if (isEditing && originalProduct) {
            // Stage the edit
            setStagedEdits(prev => ({
                ...prev,
                [originalProduct.id]: {
                    ...originalProduct,
                    ...productData,
                    id: originalProduct.id,
                    stock: Number(productData.stock),
                    price: Number(productData.price),
                    minStock: Number(productData.minStock),
                }
            }));
        } else {
            // Stage the new entry
            const tempId = `staged_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
            setStagedNewEntries(prev => [...prev, {
                ...productData,
                _tempId: tempId,
                stock: Number(productData.stock),
                price: Number(productData.price),
                minStock: Number(productData.minStock),
            }]);
        }
        setIsModalOpen(false);
    };

    // ─── Remove a staged new entry ───
    const removeStagedEntry = (tempId) => {
        setStagedNewEntries(prev => prev.filter(e => e._tempId !== tempId));
    };

    // ─── Discard a staged edit ───
    const discardStagedEdit = (id) => {
        setStagedEdits(prev => {
            const next = { ...prev };
            delete next[id];
            return next;
        });
    };

    // ─── Commit all staged changes ───
    const [isCommitting, setIsCommitting] = useState(false);
    const handleCommit = async () => {
        setIsCommitting(true);
        try {
            // Commit new entries
            for (const entry of stagedNewEntries) {
                const { _tempId, _isEdited, ...payload } = entry;
                await addProduct({
                    ...payload,
                    cost_price: Number(payload.costPrice || payload.cost_price || 0),
                    selling_price_factor: Number(payload.sellingPriceFactor || payload.selling_price_factor || 1.5),
                });
            }

            // Commit edits
            for (const [id, editData] of Object.entries(stagedEdits)) {
                const { _isEdited, ...payload } = editData;
                await updateProduct(Number(id), payload);
            }

            // Clear staged data
            setStagedNewEntries([]);
            setStagedEdits({});
        } catch (err) {
            console.error('Commit error:', err);
            alert('Some changes could not be saved. Please try again.');
        } finally {
            setIsCommitting(false);
        }
    };

    // ─── Discard all staged changes ───
    const handleDiscardAll = () => {
        setStagedNewEntries([]);
        setStagedEdits({});
    };

    const handleFileImport = async (e) => {
        const file = e.target.files[0];
        if (file) {
            const res = await importFromExcel(file);
            if (!res.success) {
                alert(res.error);
            }
        }
        e.target.value = null; // Reset input
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            {/* Header Toolbar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 'var(--space-3)' }}>
                <div>
                    <h2 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 700 }}>Inventory Management</h2>
                    <p className="text-muted" style={{ fontSize: 'var(--font-size-sm)' }}>Manage your medicines, stock levels, and categories.</p>
                </div>
                <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                    <button className="btn btn-outline" style={{ minHeight: '40px' }} onClick={() => setIsMetaModalOpen(true)}>
                        <Tag size={18} /> Manage Labels
                    </button>
                    {isAdmin && (
                        <>
                            <button className="btn btn-outline" style={{ minHeight: '40px' }} onClick={exportToExcel}>
                                <Download size={18} /> Export
                            </button>
                            <button className="btn btn-outline" style={{ minHeight: '40px' }} onClick={downloadImportTemplate} title="Download Import Template">
                                <Download size={18} /> Template
                            </button>
                            <label className="btn btn-outline" style={{ cursor: 'pointer', minHeight: '40px', margin: 0 }}>
                                <Upload size={18} /> Import
                                <input type="file" accept=".xlsx, .xls" onChange={handleFileImport} style={{ display: 'none' }} />
                            </label>
                        </>
                    )}
                    <button className="btn btn-primary" style={{ minHeight: '40px' }} onClick={handleAdd}>
                        <Plus size={18} /> Add Medicine
                    </button>
                </div>
            </div>

            {/* Low Stock Filter Banner */}
            {lowStockFilter && (
                <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: 'var(--space-3) var(--space-4)',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'rgba(249, 115, 22, 0.10)',
                    border: '1px solid rgba(249, 115, 22, 0.3)',
                    color: '#f97316',
                    fontWeight: 600,
                    fontSize: 'var(--font-size-sm)',
                }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <AlertTriangle size={18} />
                        Showing only low-stock items ({filteredInventory.length} item{filteredInventory.length !== 1 ? 's' : ''})
                    </span>
                    <button
                        onClick={clearLowStockFilter}
                        style={{
                            background: 'none',
                            border: '1px solid rgba(249, 115, 22, 0.4)',
                            borderRadius: 'var(--radius-sm)',
                            color: '#f97316',
                            padding: '4px 12px',
                            cursor: 'pointer',
                            fontWeight: 600,
                            fontSize: 'var(--font-size-xs)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px',
                        }}
                    >
                        <X size={14} /> Show All
                    </button>
                </div>
            )}

            {/* ─── Staged Changes Summary Panel ─── */}
            {hasStagedChanges && (
                <div className="card" style={{ padding: 0, overflow: 'hidden', border: '2px solid var(--color-primary)' }}>
                    <div style={{
                        padding: 'var(--space-3) var(--space-5)',
                        background: 'var(--color-primary-light)',
                        borderBottom: '1px solid var(--color-border)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 'var(--space-3)',
                    }}>
                        <h3 style={{ fontWeight: 700, fontSize: 'var(--font-size-base)', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <DollarSign size={18} /> Uncommitted Changes
                        </h3>
                        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                            <button
                                className="btn btn-outline"
                                onClick={handleDiscardAll}
                                disabled={isCommitting}
                                style={{ minHeight: '36px', fontSize: 'var(--font-size-sm)' }}
                            >
                                <X size={16} /> Discard All
                            </button>
                            <button
                                className="btn btn-primary"
                                onClick={handleCommit}
                                disabled={isCommitting}
                                style={{ minHeight: '36px', fontSize: 'var(--font-size-sm)', fontWeight: 700 }}
                            >
                                <CheckCircle size={16} /> {isCommitting ? 'Committing...' : 'Commit'}
                            </button>
                        </div>
                    </div>

                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                        gap: 'var(--space-4)',
                        padding: 'var(--space-4) var(--space-5)',
                    }}>
                        {/* Current committed value */}
                        <div style={{
                            background: 'var(--color-bg-app)',
                            borderRadius: 'var(--radius-md)',
                            padding: '12px 16px',
                            border: '1px solid var(--color-border)',
                        }}>
                            <p style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>
                                Current Inventory Value
                            </p>
                            <p style={{ fontWeight: 800, fontSize: 'var(--font-size-base)', color: 'var(--color-text-main)' }}>
                                ₵{committedTotalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                        </div>

                        {/* New entries value */}
                        {stagedNewEntries.length > 0 && (
                            <div style={{
                                background: 'rgba(34, 197, 94, 0.06)',
                                borderRadius: 'var(--radius-md)',
                                padding: '12px 16px',
                                border: '1px solid rgba(34, 197, 94, 0.25)',
                            }}>
                                <p style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--color-success)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <PackagePlus size={12} /> New Entries Value ({stagedNewEntries.length})
                                </p>
                                <p style={{ fontWeight: 800, fontSize: 'var(--font-size-base)', color: 'var(--color-success)' }}>
                                    +₵{stagedNewEntriesValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </p>
                            </div>
                        )}

                        {/* Edits value change */}
                        {Object.keys(stagedEdits).length > 0 && (
                            <div style={{
                                background: 'rgba(59, 130, 246, 0.06)',
                                borderRadius: 'var(--radius-md)',
                                padding: '12px 16px',
                                border: '1px solid rgba(59, 130, 246, 0.25)',
                            }}>
                                <p style={{ fontSize: '0.65rem', fontWeight: 600, color: '#3b82f6', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                    <PenLine size={12} /> Edits Value Change ({Object.keys(stagedEdits).length})
                                </p>
                                <p style={{ fontWeight: 800, fontSize: 'var(--font-size-base)', color: stagedEditsValue >= 0 ? 'var(--color-success)' : 'var(--color-error)' }}>
                                    {stagedEditsValue >= 0 ? '+' : ''}₵{stagedEditsValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </p>
                            </div>
                        )}

                        {/* Projected total */}
                        <div style={{
                            background: 'var(--color-primary-light)',
                            borderRadius: 'var(--radius-md)',
                            padding: '12px 16px',
                            border: '1px solid var(--color-primary)',
                        }}>
                            <p style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--color-primary)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>
                                Projected Total (After Commit)
                            </p>
                            <p style={{ fontWeight: 800, fontSize: 'var(--font-size-base)', color: 'var(--color-primary)' }}>
                                ₵{(committedTotalValue + stagedNewEntriesValue + stagedEditsValue).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </p>
                        </div>
                    </div>

                    {/* ─── Staged New Entries List ─── */}
                    {stagedNewEntries.length > 0 && (
                        <div style={{ borderTop: '1px solid var(--color-border)' }}>
                            <div style={{ padding: 'var(--space-3) var(--space-5)', background: 'rgba(34, 197, 94, 0.04)' }}>
                                <p style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--color-success)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <PackagePlus size={14} /> Staged New Entries
                                </p>
                            </div>
                            <div className="table-responsive">
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
                                    <thead>
                                        <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-app)', textAlign: 'left' }}>
                                            <th style={{ padding: '0.65rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Medicine</th>
                                            <th style={{ padding: '0.65rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Category</th>
                                            <th style={{ padding: '0.65rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Stock</th>
                                            <th style={{ padding: '0.65rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Price</th>
                                            <th style={{ padding: '0.65rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Value</th>
                                            <th style={{ padding: '0.65rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Action</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {stagedNewEntries.map(entry => (
                                            <tr key={entry._tempId} style={{
                                                borderBottom: '1px solid var(--color-border)',
                                                backgroundColor: 'rgba(34, 197, 94, 0.04)',
                                            }}>
                                                <td style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>
                                                    <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                        <span style={{
                                                            backgroundColor: 'rgba(34, 197, 94, 0.15)',
                                                            color: 'var(--color-success)',
                                                            padding: '1px 6px',
                                                            borderRadius: 'var(--radius-sm)',
                                                            fontSize: '0.65rem',
                                                            fontWeight: 800,
                                                        }}>NEW</span>
                                                        {entry.name}
                                                    </span>
                                                </td>
                                                <td style={{ padding: '0.65rem 1rem', color: 'var(--color-text-muted)' }}>{entry.category}</td>
                                                <td style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>{entry.stock} <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>{entry.unit || 'pcs'}</span></td>
                                                <td style={{ padding: '0.65rem 1rem', fontWeight: 600 }}>₵{Number(entry.price).toFixed(2)}</td>
                                                <td style={{ padding: '0.65rem 1rem', fontWeight: 700, color: 'var(--color-success)' }}>₵{(Number(entry.price) * Number(entry.stock)).toFixed(2)}</td>
                                                <td style={{ padding: '0.65rem 1rem', textAlign: 'right' }}>
                                                    <button
                                                        onClick={() => removeStagedEntry(entry._tempId)}
                                                        className="btn-icon"
                                                        style={{ color: 'var(--color-error)' }}
                                                        aria-label={`Remove staged ${entry.name}`}
                                                        title="Remove"
                                                    >
                                                        <X size={16} />
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* Filter and Search Bar */}
            <div className="card" style={{ padding: 'var(--space-3)' }}>
                <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                    <div className="search-bar" style={{ flex: '1 1 240px', border: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-surface)' }}>
                        <Search size={18} className="text-muted" />
                        <input
                            type="search"
                            placeholder="Search by brand or generic name..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                        />
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', flex: '0 1 200px' }}>
                        <SlidersHorizontal size={18} className="text-muted" />
                        <select
                            className="input-field"
                            value={selectedCategory}
                            onChange={(e) => setSelectedCategory(e.target.value)}
                            style={{ minHeight: '40px' }}
                        >
                            <option value="">All Categories</option>
                            {categories.map(cat => (
                                <option key={cat} value={cat}>{cat}</option>
                            ))}
                        </select>
                    </div>
                </div>
            </div>

            {/* Inventory Table */}
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                <div className="table-responsive">
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
                        <thead>
                            <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-app)', textAlign: 'left' }}>
                                <th style={{ padding: '0.85rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Medicine & Generic</th>
                                <th style={{ padding: '0.85rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Category</th>
                                <th style={{ padding: '0.85rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Stock</th>
                                <th style={{ padding: '0.85rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Price</th>
                                <th style={{ padding: '0.85rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Expiry</th>
                                <th style={{ padding: '0.85rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Status</th>
                                <th style={{ padding: '0.85rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredInventory.map((product) => {
                                const isLowStock = product.stock <= product.minStock;
                                const isDuplicate = nameCounts[(product.name || '').toLowerCase()] > 1;
                                const isEdited = product._isEdited;
                                return (
                                    <tr
                                        key={product.id}
                                        style={{
                                            borderBottom: '1px solid var(--color-border)',
                                            transition: 'background-color var(--transition-fast)',
                                            backgroundColor: isEdited
                                                ? 'rgba(59, 130, 246, 0.06)'
                                                : isDuplicate
                                                    ? 'rgba(245, 158, 11, 0.05)'
                                                    : 'transparent'
                                        }}
                                        onMouseEnter={(e) => e.currentTarget.style.backgroundColor = isEdited ? 'rgba(59, 130, 246, 0.10)' : isDuplicate ? 'rgba(245, 158, 11, 0.1)' : 'var(--color-bg-app)'}
                                        onMouseLeave={(e) => e.currentTarget.style.backgroundColor = isEdited ? 'rgba(59, 130, 246, 0.06)' : isDuplicate ? 'rgba(245, 158, 11, 0.05)' : 'transparent'}
                                    >
                                        <td style={{ padding: '0.85rem 1rem' }}>
                                            <div style={{ fontWeight: 600, color: isDuplicate ? 'var(--color-warning)' : 'var(--color-text-main)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                                {isEdited && (
                                                    <span style={{
                                                        backgroundColor: 'rgba(59, 130, 246, 0.15)',
                                                        color: '#3b82f6',
                                                        padding: '1px 6px',
                                                        borderRadius: 'var(--radius-sm)',
                                                        fontSize: '0.65rem',
                                                        fontWeight: 800,
                                                    }}>EDITED</span>
                                                )}
                                                {product.name}
                                                {isDuplicate && <AlertTriangle size={14} color="var(--color-warning)" title="Duplicate Item" />}
                                            </div>
                                            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{product.genericName}</div>
                                        </td>
                                        <td style={{ padding: '0.85rem 1rem', color: 'var(--color-text-muted)' }}>{product.category}</td>
                                        <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>
                                            {product.stock} <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>{product.unit || 'pcs'}</span>
                                        </td>
                                        <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>₵{Number(product.price).toFixed(2)}</td>
                                        <td style={{ padding: '0.85rem 1rem', color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>{product.expiryDate}</td>
                                        <td style={{ padding: '0.85rem 1rem' }}>
                                            <span style={{
                                                backgroundColor: isLowStock ? 'rgba(239, 68, 68, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                                                color: isLowStock ? 'var(--color-error)' : 'var(--color-success)',
                                                padding: '3px 8px',
                                                borderRadius: 'var(--radius-full)',
                                                fontSize: '0.75rem',
                                                fontWeight: 700
                                            }}>
                                                {isLowStock ? 'Low Stock' : 'In Stock'}
                                            </span>
                                        </td>
                                        <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                                            <div style={{ display: 'inline-flex', gap: '0.5rem' }}>
                                                {isEdited && (
                                                    <button
                                                        onClick={() => discardStagedEdit(product.id)}
                                                        className="btn-icon"
                                                        style={{ color: 'var(--color-text-muted)' }}
                                                        aria-label={`Discard edits for ${product.name}`}
                                                        title="Discard edit"
                                                    >
                                                        <X size={16} />
                                                    </button>
                                                )}
                                                <button
                                                    onClick={() => handleEdit(product)}
                                                    className="btn-icon"
                                                    style={{ color: 'var(--color-primary)' }}
                                                    aria-label={`Edit ${product.name}`}
                                                >
                                                    <Edit2 size={16} />
                                                </button>
                                                <button
                                                    onClick={() => deleteProduct(product.id)}
                                                    className="btn-icon"
                                                    style={{ color: 'var(--color-error)' }}
                                                    aria-label={`Delete ${product.name}`}
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })}
                            {filteredInventory.length === 0 && (
                                <tr>
                                    <td colSpan="7" style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--color-text-muted)' }}>
                                        {lowStockFilter
                                            ? 'All stock levels are healthy — no low-stock items found.'
                                            : 'No medicines found matching the current search criteria.'}
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            <AddEditProductModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                product={editingProduct}
                onStageSave={handleModalSave}
            />

            <ManageMetadataModal
                isOpen={isMetaModalOpen}
                onClose={() => setIsMetaModalOpen(false)}
            />
        </div>
    );
};

export default Inventory;
