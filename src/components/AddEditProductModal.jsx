/* eslint-disable react-hooks/set-state-in-effect */
import React, { useState, useEffect } from 'react';
import { useInventory } from '../context/InventoryContext';
import { X } from 'lucide-react';

const AddEditProductModal = ({ isOpen, onClose, product, onStageSave }) => {
    const { addProduct, updateProduct, categories, units } = useInventory();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [formData, setFormData] = useState({
        name: '',
        genericName: '',
        category: '',
        unit: 'pcs',
        stock: 0,
        minStock: 10,
        costPrice: 0,
        sellingPriceFactor: 1.5,
        price: 0,
        expiryDate: ''
    });

    useEffect(() => {
        setErrorMsg('');
        if (product) {
            setFormData({
                ...product,
                unit: product.unit || 'pcs',
                costPrice: product.cost_price || 0,
                sellingPriceFactor: product.selling_price_factor || 1.5
            });
        } else {
            setFormData({
                name: '',
                genericName: '',
                category: product?.category || categories[0] || '',
                unit: product?.unit || units[0] || 'pcs',
                stock: 0,
                minStock: 10,
                costPrice: 0,
                sellingPriceFactor: 1.5,
                price: 0,
                expiryDate: ''
            });
        }
    }, [product, isOpen, categories, units]);

    if (!isOpen) return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setIsSubmitting(true);
        setErrorMsg('');

        const payload = {
            ...formData,
            stock: Number(formData.stock),
            minStock: Number(formData.minStock),
            cost_price: Number(formData.costPrice),
            selling_price_factor: Number(formData.sellingPriceFactor),
            price: Number(formData.price)
        };

        // If onStageSave is provided, stage the change instead of saving directly
        if (onStageSave) {
            onStageSave(payload, !!product, product);
            setIsSubmitting(false);
            return;
        }

        // Legacy direct-save path (fallback)
        let res;
        if (product) {
            res = await updateProduct(product.id, payload);
        } else {
            res = await addProduct(payload);
        }

        setIsSubmitting(false);

        if (res && res.success) {
            onClose();
        } else {
            setErrorMsg(res?.error || 'Failed to save medicine. Please check your network or try again.');
        }
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        
        setFormData(prev => {
            const updated = { ...prev, [name]: value };
            
            // Auto-calculate price based on costPrice and sellingPriceFactor
            if (name === 'costPrice' || name === 'sellingPriceFactor') {
                const cp = name === 'costPrice' ? Number(value) : Number(updated.costPrice);
                const spf = name === 'sellingPriceFactor' ? Number(value) : Number(updated.sellingPriceFactor);
                updated.price = (cp * spf).toFixed(2);
            }
            
            return updated;
        });
    };

    return (
        <div className="sidebar-overlay" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', zIndex: 1100 }}>
            <div className="card" style={{ 
                width: '100%', 
                maxWidth: '580px', 
                maxHeight: '90dvh',
                display: 'flex',
                flexDirection: 'column',
                padding: 0, 
                animation: 'fadeIn 0.2s ease-out',
                overflow: 'hidden'
            }}>
                <div style={{
                    padding: 'var(--space-4) var(--space-5)',
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexShrink: 0
                }}>
                    <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
                        {product ? 'Edit Medicine Details' : 'Add New Medicine'}
                    </h3>
                    <button onClick={onClose} style={{ color: 'var(--color-text-muted)', padding: '4px' }} aria-label="Close modal">
                        <X size={22} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} style={{ padding: 'var(--space-5)', overflowY: 'auto', flex: 1, WebkitOverflowScrolling: 'touch' }}>
                    {errorMsg && (
                        <div style={{
                            padding: 'var(--space-3) var(--space-4)',
                            marginBottom: 'var(--space-4)',
                            borderRadius: 'var(--radius-md)',
                            backgroundColor: 'rgba(239, 68, 68, 0.12)',
                            border: '1px solid var(--color-error)',
                            color: 'var(--color-error)',
                            fontSize: 'var(--font-size-sm)',
                            fontWeight: 600
                        }}>
                            {errorMsg}
                        </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
                        <div style={{ gridColumn: '1 / -1' }}>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Brand / Product Name</label>
                            <input
                                required
                                className="input-field"
                                name="name"
                                value={formData.name}
                                onChange={handleChange}
                                placeholder="e.g. Panadol Extra"
                            />
                        </div>

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Generic Name</label>
                            <input
                                required
                                className="input-field"
                                name="genericName"
                                value={formData.genericName}
                                onChange={handleChange}
                                placeholder="e.g. Paracetamol"
                            />
                        </div>

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Category</label>
                            <select
                                required
                                className="input-field"
                                name="category"
                                value={formData.category}
                                onChange={handleChange}
                            >
                                <option value="">Select Category</option>
                                {categories.map(cat => (
                                    <option key={cat} value={cat}>{cat}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Dispensing Unit</label>
                            <select
                                required
                                className="input-field"
                                name="unit"
                                value={formData.unit}
                                onChange={handleChange}
                            >
                                {units.map(unit => (
                                    <option key={unit} value={unit}>{unit}</option>
                                ))}
                            </select>
                        </div>

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Current Stock Quantity</label>
                            <input
                                required
                                type="number"
                                min="0"
                                className="input-field"
                                name="stock"
                                value={formData.stock}
                                onChange={handleChange}
                            />
                        </div>

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Min. Stock Alert Level</label>
                            <input
                                required
                                type="number"
                                min="0"
                                className="input-field"
                                name="minStock"
                                value={formData.minStock}
                                onChange={handleChange}
                            />
                        </div>

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Cost Price (₵)</label>
                            <input
                                required
                                type="number"
                                step="0.01"
                                min="0"
                                className="input-field"
                                name="costPrice"
                                value={formData.costPrice}
                                onChange={handleChange}
                            />
                        </div>

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Selling Price Factor</label>
                            <input
                                required
                                type="number"
                                step="0.01"
                                min="0.1"
                                className="input-field"
                                name="sellingPriceFactor"
                                value={formData.sellingPriceFactor}
                                onChange={handleChange}
                            />
                        </div>

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Calculated Selling Price (₵)</label>
                            <input
                                required
                                type="number"
                                step="0.01"
                                min="0"
                                className="input-field"
                                name="price"
                                value={formData.price}
                                onChange={handleChange}
                                readOnly
                                style={{ backgroundColor: 'var(--color-bg-secondary)' }}
                            />
                        </div>

                        <div>
                            <label style={{ display: 'block', marginBottom: '0.35rem', fontWeight: 600, fontSize: '0.85rem' }}>Expiry Date</label>
                            <input
                                required
                                type="date"
                                className="input-field"
                                name="expiryDate"
                                value={formData.expiryDate}
                                onChange={handleChange}
                            />
                        </div>
                    </div>

                    {/* Info note when staging */}
                    {onStageSave && (
                        <div style={{
                            padding: 'var(--space-2) var(--space-3)',
                            marginBottom: 'var(--space-3)',
                            borderRadius: 'var(--radius-sm)',
                            backgroundColor: 'rgba(59, 130, 246, 0.08)',
                            border: '1px solid rgba(59, 130, 246, 0.2)',
                            color: '#3b82f6',
                            fontSize: 'var(--font-size-xs)',
                            fontWeight: 500,
                        }}>
                            💡 This change will be staged. Click <strong>Commit</strong> on the inventory page to save all changes to the database.
                        </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-3)', marginTop: 'var(--space-6)', borderTop: '1px solid var(--color-border)', paddingTop: 'var(--space-4)' }}>
                        <button type="button" className="btn btn-outline" style={{ minHeight: '42px' }} onClick={onClose} disabled={isSubmitting}>Cancel</button>
                        <button type="submit" className="btn btn-primary" style={{ minHeight: '42px', fontWeight: 700 }} disabled={isSubmitting}>
                            {isSubmitting
                                ? 'Saving...'
                                : onStageSave
                                    ? (product ? 'Stage Edit' : 'Stage Entry')
                                    : (product ? 'Update Details' : 'Save Medicine')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default AddEditProductModal;
