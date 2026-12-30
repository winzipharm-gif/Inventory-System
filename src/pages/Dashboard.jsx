/* eslint-disable no-unused-vars */
import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useInventory } from '../context/InventoryContext';
import { exportStaffSalesToExcel, exportMonthlySalesToExcel } from '../utils/excelUtils';
import {
    TrendingUp, AlertTriangle, Package, DollarSign, Activity,
    Users, ChevronDown, ChevronRight, Clock, ArrowLeft, Eye,
    Download, BarChart3, LayoutDashboard, Search, X, Calendar
} from 'lucide-react';

/* ─── Helpers ─── */
const formatCurrency = (value) =>
    `₵${(Number(value) || 0).toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    })}`;

const parseSaleDate = (raw) => {
    if (!raw) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
};

const getItemKey = (item) => {
    if (item.productId !== null && item.productId !== undefined && item.productId !== '') {
        return `id:${item.productId}`;
    }
    return `name:${(item.name || 'unknown').trim().toLowerCase()}`;
};

const getTodayInputValue = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
};

const getCurrentMonthInputValue = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const PERIOD_OPTIONS = [
    { value: 'all', label: 'All Time' },
    { value: 'today', label: 'Today' },
    { value: 'week', label: 'Last 7 Days' },
    { value: 'this_month', label: 'This Month' },
    { value: 'last_month', label: 'Last Month' },
    { value: 'ytd', label: 'This Year (YTD)' },
    { value: 'month', label: 'Specific Month' },
    { value: 'custom', label: 'Custom Date Range' },
];

const getPeriodLabel = (period, selectedMonth, startDate, endDate) => {
    const now = new Date();
    switch (period) {
        case 'today':
            return `Today (${now.toLocaleDateString('en-GB')})`;
        case 'week':
            return 'Last 7 Days';
        case 'this_month':
            return now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        case 'last_month': {
            const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            return lm.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        }
        case 'ytd':
            return `YTD ${now.getFullYear()}`;
        case 'month': {
            if (!selectedMonth) return 'Selected Month';
            const [y, m] = selectedMonth.split('-').map(Number);
            if (!y || !m) return selectedMonth;
            return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
        }
        case 'custom': {
            if (startDate && endDate) return `${startDate} to ${endDate}`;
            if (startDate) return `From ${startDate}`;
            if (endDate) return `Until ${endDate}`;
            return 'Custom Range';
        }
        default:
            return 'All Time';
    }
};

const filterSalesByPeriod = (sales, period, selectedMonth, startDate, endDate) => {
    const now = new Date();
    const todayStr = now.toDateString();
    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();

    return sales.filter(sale => {
        const d = parseSaleDate(sale.date);
        if (!d) return period === 'all';

        switch (period) {
            case 'today':
                return d.toDateString() === todayStr;
            case 'week': {
                const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
                const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
                return d >= start && d <= end;
            }
            case 'this_month':
                return d.getMonth() === thisMonth && d.getFullYear() === thisYear;
            case 'last_month': {
                const lm = new Date(thisYear, thisMonth - 1, 1);
                return d.getMonth() === lm.getMonth() && d.getFullYear() === lm.getFullYear();
            }
            case 'ytd':
                return d.getFullYear() === thisYear;
            case 'month': {
                if (!selectedMonth) return true;
                const [y, m] = selectedMonth.split('-').map(Number);
                if (!y || !m) return true;
                return d.getFullYear() === y && d.getMonth() === (m - 1);
            }
            case 'custom': {
                if (startDate) {
                    const [sy, sm, sd] = startDate.split('-').map(Number);
                    const start = new Date(sy, sm - 1, sd, 0, 0, 0, 0);
                    if (d < start) return false;
                }
                if (endDate) {
                    const [ey, em, ed] = endDate.split('-').map(Number);
                    const end = new Date(ey, em - 1, ed, 23, 59, 59, 999);
                    if (d > end) return false;
                }
                return true;
            }
            default:
                return true;
        }
    });
};

const aggregateItemFrequency = (salesList, inventoryList) => {
    const map = {};
    const inventoryById = new Map(inventoryList.map(p => [Number(p.id), p]));

    salesList.forEach(sale => {
        const saleDate = parseSaleDate(sale.date);
        const seenInSale = new Set();

        (sale.details || []).forEach(item => {
            const key = getItemKey(item);
            const invProduct = item.productId !== null && item.productId !== undefined
                ? inventoryById.get(Number(item.productId))
                : null;

            if (!map[key]) {
                map[key] = {
                    key,
                    productId: item.productId ?? null,
                    name: invProduct?.name || item.name || 'Unknown Item',
                    genericName: invProduct?.genericName || '',
                    category: invProduct?.category || 'Uncategorized',
                    unit: invProduct?.unit || 'pcs',
                    timesSold: 0,
                    unitsSold: 0,
                    revenue: 0,
                    lastSoldDate: null,
                };
            }

            const qty = Number(item.quantity) || 0;
            const price = Number(item.price) || 0;
            map[key].unitsSold += qty;
            map[key].revenue += qty * price;

            if (!seenInSale.has(key)) {
                map[key].timesSold += 1;
                seenInSale.add(key);
            }

            if (saleDate && (!map[key].lastSoldDate || saleDate > map[key].lastSoldDate)) {
                map[key].lastSoldDate = saleDate;
            }
        });
    });

    return Object.values(map);
};


const Dashboard = () => {
    const { inventory, sales } = useInventory();
    const navigate = useNavigate();

    // ─── Top-level Admin Dashboard tabs ───
    const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'frequency'

    // ─── Staff drill-down state ───
    const [selectedStaffId, setSelectedStaffId] = useState(null);
    const [expandedSaleId, setExpandedSaleId] = useState(null);

    // ─── Modals ───
    const [isMonthlyModalOpen, setIsMonthlyModalOpen] = useState(false);
    const [isExportModalOpen, setIsExportModalOpen] = useState(false);
    const [exportInitialStaffId, setExportInitialStaffId] = useState('all');

    // ─── Date reference ───
    const dateRefs = useMemo(() => {
        const current = new Date();
        const year = current.getFullYear();
        const month = current.getMonth();
        const prevMonthDate = new Date(year, month - 1, 1);
        return {
            now: current,
            today: current.toDateString(),
            thisMonth: month,
            thisYear: year,
            thisMonthLabel: current.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
            thisMonthShort: current.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
            lastMonth: prevMonthDate.getMonth(),
            lastMonthYear: prevMonthDate.getFullYear(),
        };
    }, []);
    const { now, today, thisMonth, thisYear, thisMonthLabel, thisMonthShort, lastMonth, lastMonthYear } = dateRefs;

    // ─── Inventory Metrics ───
    const totalProducts = inventory.length;
    const lowStockItems = inventory.filter(item => item.stock <= item.minStock);
    const totalValue = inventory.reduce((acc, item) => acc + ((Number(item.price) || 0) * (Number(item.stock) || 0)), 0);

    // ─── Sales Calculations ───
    const todaysSalesList = useMemo(
        () => sales.filter(sale => {
            const d = parseSaleDate(sale.date);
            return d && d.toDateString() === today;
        }),
        [sales, today]
    );
    const todaysSales = useMemo(
        () => todaysSalesList.reduce((acc, sale) => acc + (Number(sale.total) || 0), 0),
        [todaysSalesList]
    );

    const thisMonthSalesList = useMemo(
        () => sales.filter(sale => {
            const d = parseSaleDate(sale.date);
            return d && d.getMonth() === thisMonth && d.getFullYear() === thisYear;
        }),
        [sales, thisMonth, thisYear]
    );
    const thisMonthSales = useMemo(
        () => thisMonthSalesList.reduce((acc, sale) => acc + (Number(sale.total) || 0), 0),
        [thisMonthSalesList]
    );

    const lastMonthSales = useMemo(
        () => sales
            .filter(sale => {
                const d = parseSaleDate(sale.date);
                return d && d.getMonth() === lastMonth && d.getFullYear() === lastMonthYear;
            })
            .reduce((acc, sale) => acc + (Number(sale.total) || 0), 0),
        [sales, lastMonth, lastMonthYear]
    );

    const ytdSalesList = useMemo(
        () => sales.filter(sale => {
            const d = parseSaleDate(sale.date);
            return d && d.getFullYear() === thisYear;
        }),
        [sales, thisYear]
    );
    const ytdSales = useMemo(
        () => ytdSalesList.reduce((acc, sale) => acc + (Number(sale.total) || 0), 0),
        [ytdSalesList]
    );

    // ─── Product Movement (safe keying for deleted items too) ───
    const productMovement = useMemo(() => {
        const list = aggregateItemFrequency(sales, inventory);
        return list.sort((a, b) => b.unitsSold - a.unitsSold);
    }, [sales, inventory]);

    const fastestProduct = productMovement[0] || null;
    const leastProduct = productMovement.length > 0 ? productMovement[productMovement.length - 1] : null;

    const momSubtext = useMemo(() => {
        const countLabel = `${thisMonthSalesList.length} sale${thisMonthSalesList.length !== 1 ? 's' : ''}`;
        if (lastMonthSales === 0) {
            return `${thisMonthShort} · ${countLabel}`;
        }
        const pct = ((thisMonthSales - lastMonthSales) / lastMonthSales) * 100;
        return `${thisMonthShort} · ${pct >= 0 ? '+' : ''}${pct.toFixed(1)}% vs last mo`;
    }, [thisMonthSales, lastMonthSales, thisMonthSalesList.length, thisMonthShort]);

    // ─── Sales grouped by staff ───
    const staffSalesSummary = useMemo(() => {
        const staffMap = {};
        sales.forEach(sale => {
            const staffId = sale.staffUserId || '_unattributed';
            const staffName = sale.staffName || 'Unattributed';
            if (!staffMap[staffId]) {
                staffMap[staffId] = {
                    staffId,
                    staffName,
                    totalSales: 0,
                    transactionCount: 0,
                    todaySales: 0,
                    todayCount: 0,
                    monthSales: 0,
                    sales: []
                };
            }
            const saleTotal = Number(sale.total) || 0;
            staffMap[staffId].totalSales += saleTotal;
            staffMap[staffId].transactionCount += 1;
            staffMap[staffId].sales.push(sale);

            const saleDate = parseSaleDate(sale.date);
            if (saleDate && saleDate.toDateString() === today) {
                staffMap[staffId].todaySales += saleTotal;
                staffMap[staffId].todayCount += 1;
            }
            if (saleDate && saleDate.getMonth() === thisMonth && saleDate.getFullYear() === thisYear) {
                staffMap[staffId].monthSales += saleTotal;
            }
        });

        return Object.values(staffMap).sort((a, b) => b.totalSales - a.totalSales);
    }, [sales, today, thisMonth, thisYear]);

    const selectedStaff = selectedStaffId
        ? staffSalesSummary.find(s => s.staffId === selectedStaffId)
        : null;

    const toggleExpand = (saleId) => {
        setExpandedSaleId(prev => prev === saleId ? null : saleId);
    };

    const openExportModal = (staffId = 'all') => {
        setExportInitialStaffId(staffId);
        setIsExportModalOpen(true);
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                <div>
                    <h2 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 700 }}>Dashboard</h2>
                    <p className="text-muted">Overview of your pharmacy's performance.</p>
                </div>
                <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-muted)', paddingTop: 'var(--space-1)' }}>
                    {now.toLocaleDateString('en-US', { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' })}
                </div>
            </div>

            {/* ─── Dashboard Tabs ─── */}
            <div style={{
                display: 'inline-flex',
                gap: '4px',
                padding: '4px',
                backgroundColor: 'var(--color-bg-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-lg)',
                alignSelf: 'flex-start',
                flexWrap: 'wrap',
            }}>
                <TabButton
                    active={activeTab === 'overview'}
                    icon={LayoutDashboard}
                    label="Overview"
                    onClick={() => setActiveTab('overview')}
                />
                <TabButton
                    active={activeTab === 'frequency'}
                    icon={BarChart3}
                    label="Item Sales Frequency"
                    onClick={() => setActiveTab('frequency')}
                />
            </div>

            {activeTab === 'overview' ? (
                <>
                    {/* ─── Key Metrics Grid ─── */}
                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
                        gap: 'var(--space-4)'
                    }}>
                        <MetricCard title="Total Inventory" value={totalProducts} icon={Package} color="blue" subtext="Items in stock" onClick={() => navigate('/inventory')} />
                        <MetricCard title="Low Stock Alert" value={lowStockItems.length} icon={AlertTriangle} color="orange" isAlert={lowStockItems.length > 0} subtext="Items need attention" onClick={() => navigate('/inventory?filter=low-stock')} />
                        <MetricCard title="Today's Sales" value={formatCurrency(todaysSales)} icon={DollarSign} color="green" subtext={`${todaysSalesList.length} sale${todaysSalesList.length !== 1 ? 's' : ''} today`} onClick={() => navigate('/sales')} />
                        <MetricCard title="Fastest Moving" value={fastestProduct?.name || 'N/A'} icon={TrendingUp} color="green" subtext={fastestProduct ? `${fastestProduct.unitsSold} units sold` : 'No sales yet'} onClick={() => setActiveTab('frequency')} />
                        <MetricCard title="Least Moving" value={leastProduct?.name || 'N/A'} icon={Activity} color="orange" subtext={leastProduct ? `${leastProduct.unitsSold} units sold` : 'No sales yet'} onClick={() => setActiveTab('frequency')} />
                        <MetricCard
                            title="Monthly Sales"
                            value={formatCurrency(thisMonthSales)}
                            icon={TrendingUp}
                            color="blue"
                            subtext={momSubtext}
                            onClick={() => setIsMonthlyModalOpen(true)}
                        />
                        <MetricCard
                            title="YTD Revenue"
                            value={formatCurrency(ytdSales)}
                            icon={Activity}
                            color="purple"
                            subtext={`${thisYear} · ${ytdSalesList.length} sale${ytdSalesList.length !== 1 ? 's' : ''}`}
                            onClick={() => navigate('/invoices')}
                        />
                        <MetricCard title="Inventory Value" value={formatCurrency(totalValue)} icon={DollarSign} color="green" subtext="Total asset value" onClick={() => navigate('/inventory')} />
                    </div>

                    <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 360px), 1fr))',
                        gap: 'var(--space-6)',
                        alignItems: 'start'
                    }}>
                        {/* Low Stock Table */}
                        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                            <div style={{
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                padding: 'var(--space-4) var(--space-5)',
                                borderBottom: '1px solid var(--color-border)'
                            }}>
                                <h3 style={{ fontWeight: 600, fontSize: 'var(--font-size-base)' }}>Low Stock Warnings</h3>
                                <button
                                    className="text-primary"
                                    style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, cursor: 'pointer', background: 'none', border: 'none' }}
                                    onClick={() => navigate('/inventory?filter=low-stock')}
                                >
                                    View All
                                </button>
                            </div>

                            {lowStockItems.length === 0 ? (
                                <div className="text-muted" style={{ padding: '2.5rem', textAlign: 'center' }}>All stock levels are healthy.</div>
                            ) : (
                                <div className="table-responsive">
                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
                                        <thead>
                                            <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-app)', textAlign: 'left' }}>
                                                <th style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Medicine</th>
                                                <th style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Category</th>
                                                <th style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Stock</th>
                                                <th style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Status</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {lowStockItems.slice(0, 5).map(item => (
                                                <tr
                                                    key={item.id}
                                                    onClick={() => navigate('/inventory?filter=low-stock')}
                                                    style={{
                                                        borderBottom: '1px solid var(--color-border)',
                                                        cursor: 'pointer',
                                                        transition: 'background-color var(--transition-fast)'
                                                    }}
                                                    onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--color-bg-app)'}
                                                    onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                                                >
                                                    <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>{item.name}</td>
                                                    <td style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)' }}>{item.category}</td>
                                                    <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: 'var(--color-error)' }}>{item.stock} {item.unit || 'pcs'}</td>
                                                    <td style={{ padding: '0.75rem 1rem' }}>
                                                        <span style={{
                                                            backgroundColor: 'rgba(239, 68, 68, 0.12)',
                                                            color: 'var(--color-error)',
                                                            padding: '3px 8px',
                                                            borderRadius: 'var(--radius-full)',
                                                            fontSize: '0.75rem',
                                                            fontWeight: 700
                                                        }}>
                                                            Low
                                                        </span>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>

                        {/* Quick Actions */}
                        <div className="card">
                            <h3 style={{ fontWeight: 600, fontSize: 'var(--font-size-base)', marginBottom: 'var(--space-4)' }}>Quick Actions</h3>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                                <button className="btn btn-primary" style={{ justifyContent: 'flex-start', minHeight: '44px' }} onClick={() => navigate('/sales')}>
                                    <TrendingUp size={18} /> New POS Sale
                                </button>
                                <button className="btn btn-outline" style={{ justifyContent: 'flex-start', minHeight: '44px' }} onClick={() => navigate('/inventory')}>
                                    <Package size={18} /> Add New Medicine
                                </button>
                                <button className="btn btn-outline" style={{ justifyContent: 'flex-start', minHeight: '44px' }} onClick={() => setActiveTab('frequency')}>
                                    <BarChart3 size={18} /> View Item Sales Frequency
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* ═══════════════════════════════════════════════════════
                        SALES BY STAFF — Admin drill-down section
                    ═══════════════════════════════════════════════════════ */}
                    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                        <div style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: 'var(--space-3)',
                            padding: 'var(--space-4) var(--space-5)',
                            borderBottom: '1px solid var(--color-border)',
                            background: 'var(--color-bg-app)'
                        }}>
                            {selectedStaff ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                                    <button
                                        onClick={() => { setSelectedStaffId(null); setExpandedSaleId(null); }}
                                        style={{
                                            display: 'flex', alignItems: 'center', gap: '4px',
                                            cursor: 'pointer', color: 'var(--color-primary)', fontWeight: 600,
                                            fontSize: 'var(--font-size-sm)', background: 'none', border: 'none'
                                        }}
                                    >
                                        <ArrowLeft size={16} /> Back
                                    </button>
                                    <h3 style={{ fontWeight: 700, fontSize: 'var(--font-size-base)' }}>
                                        Sales by {selectedStaff.staffName}
                                    </h3>
                                    <span style={{
                                        background: 'var(--color-primary-light)',
                                        color: 'var(--color-primary)',
                                        padding: '2px 10px',
                                        borderRadius: 'var(--radius-full)',
                                        fontSize: 'var(--font-size-xs)',
                                        fontWeight: 700
                                    }}>
                                        {selectedStaff.transactionCount} transaction{selectedStaff.transactionCount !== 1 ? 's' : ''}
                                    </span>
                                </div>
                            ) : (
                                <h3 style={{ fontWeight: 700, fontSize: 'var(--font-size-base)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    <Users size={18} /> Sales by Staff
                                </h3>
                            )}

                            <button
                                className="btn btn-outline"
                                style={{ minHeight: '36px', fontSize: 'var(--font-size-sm)' }}
                                disabled={sales.length === 0}
                                onClick={() => openExportModal(selectedStaff ? selectedStaff.staffId : 'all')}
                            >
                                <Download size={16} /> Export Excel (.xlsx)
                            </button>
                        </div>

                        {/* Staff summary cards (overview) */}
                        {!selectedStaff && (
                            staffSalesSummary.length === 0 ? (
                                <div className="text-muted" style={{ padding: '2.5rem', textAlign: 'center' }}>
                                    No sales recorded yet.
                                </div>
                            ) : (
                                <div style={{ padding: 'var(--space-4) var(--space-5)' }}>
                                    <div style={{
                                        display: 'grid',
                                        gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
                                        gap: 'var(--space-4)'
                                    }}>
                                        {staffSalesSummary.map(staff => (
                                            <StaffSummaryCard
                                                key={staff.staffId}
                                                staff={staff}
                                                onClick={() => { setSelectedStaffId(staff.staffId); setExpandedSaleId(null); }}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )
                        )}

                        {/* Drill-down: individual staff sales table */}
                        {selectedStaff && (
                            <div>
                                {/* Mini metrics for this staff */}
                                <div style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                                    gap: 'var(--space-3)',
                                    padding: 'var(--space-4) var(--space-5)',
                                    borderBottom: '1px solid var(--color-border)'
                                }}>
                                    <MiniStat label="Today" value={formatCurrency(selectedStaff.todaySales)} sub={`${selectedStaff.todayCount} sale${selectedStaff.todayCount !== 1 ? 's' : ''}`} />
                                    <MiniStat label="This Month" value={formatCurrency(selectedStaff.monthSales)} />
                                    <MiniStat label="All Time" value={formatCurrency(selectedStaff.totalSales)} sub={`${selectedStaff.transactionCount} total`} />
                                </div>

                                {/* Sales rows */}
                                <div className="table-responsive">
                                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
                                        <thead>
                                            <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-app)', textAlign: 'left' }}>
                                                <th style={{ padding: '0.75rem 1rem', width: '36px' }}></th>
                                                <th style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Sale #</th>
                                                <th style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Date & Time</th>
                                                <th style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Customer</th>
                                                <th style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Items</th>
                                                <th style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Total</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {[...selectedStaff.sales]
                                                .sort((a, b) => new Date(b.date) - new Date(a.date))
                                                .map(sale => (
                                                    <React.Fragment key={sale.id}>
                                                        <tr
                                                            onClick={() => toggleExpand(sale.id)}
                                                            style={{
                                                                borderBottom: expandedSaleId === sale.id ? 'none' : '1px solid var(--color-border)',
                                                                cursor: 'pointer',
                                                                transition: 'background-color var(--transition-fast)',
                                                            }}
                                                            onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--color-bg-app)'}
                                                            onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                                                        >
                                                            <td style={{ padding: '0.75rem 0.5rem 0.75rem 1rem', color: 'var(--color-text-muted)' }}>
                                                                {expandedSaleId === sale.id
                                                                    ? <ChevronDown size={16} />
                                                                    : <ChevronRight size={16} />}
                                                            </td>
                                                            <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>#{sale.id}</td>
                                                            <td style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)' }}>
                                                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                                                    <Clock size={13} />
                                                                    {new Date(sale.date).toLocaleString('en-US', {
                                                                        month: 'short', day: 'numeric', year: 'numeric',
                                                                        hour: '2-digit', minute: '2-digit'
                                                                    })}
                                                                </span>
                                                            </td>
                                                            <td style={{ padding: '0.75rem 1rem', fontWeight: 500 }}>
                                                                {sale.buyerDetails?.name || 'Cash Customer'}
                                                            </td>
                                                            <td style={{ padding: '0.75rem 1rem', color: 'var(--color-text-muted)' }}>
                                                                {sale.items} item{sale.items !== 1 ? 's' : ''}
                                                            </td>
                                                            <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: 'var(--color-primary)' }}>
                                                                {formatCurrency(sale.total)}
                                                            </td>
                                                        </tr>

                                                        {expandedSaleId === sale.id && sale.details && (
                                                            <tr>
                                                                <td colSpan="6" style={{ padding: 0 }}>
                                                                    <AdminSaleDetailPanel sale={sale} />
                                                                </td>
                                                            </tr>
                                                        )}
                                                    </React.Fragment>
                                                ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        )}
                    </div>
                </>
            ) : (
                <ItemSalesFrequencyTab sales={sales} inventory={inventory} />
            )}

            {/* ─── Monthly Sales Items Modal ─── */}
            {isMonthlyModalOpen && (
                <MonthlySalesModal
                    isOpen={isMonthlyModalOpen}
                    onClose={() => setIsMonthlyModalOpen(false)}
                    monthLabel={thisMonthLabel}
                    monthlySales={thisMonthSalesList}
                    inventory={inventory}
                />
            )}

            {/* ─── Export Staff Sales Modal ─── */}
            {isExportModalOpen && (
                <ExportStaffSalesModal
                    isOpen={isExportModalOpen}
                    onClose={() => setIsExportModalOpen(false)}
                    staffList={staffSalesSummary}
                    allSales={sales}
                    initialStaffId={exportInitialStaffId}
                />
            )}
        </div>
    );
};


/* ─── Tab Button ─── */
const TabButton = ({ active, icon: Icon, label, onClick }) => (
    <button
        onClick={onClick}
        style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 16px',
            borderRadius: 'var(--radius-md)',
            fontSize: 'var(--font-size-sm)',
            fontWeight: 600,
            backgroundColor: active ? 'var(--color-primary)' : 'transparent',
            color: active ? '#ffffff' : 'var(--color-text-muted)',
            transition: 'all var(--transition-fast)',
            border: 'none',
            cursor: 'pointer',
        }}
    >
        <Icon size={16} />
        {label}
    </button>
);


/* ─── Reusable Period Controls ─── */
const PeriodControls = ({
    period, onPeriodChange,
    selectedMonth, onMonthChange,
    startDate, onStartDateChange,
    endDate, onEndDateChange
}) => (
    <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ minWidth: '170px', flex: '1 1 170px' }}>
            <label style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px' }}>
                Period
            </label>
            <select
                className="input-field"
                value={period}
                onChange={(e) => onPeriodChange(e.target.value)}
                style={{ minHeight: '38px', fontSize: 'var(--font-size-sm)' }}
            >
                {PERIOD_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
            </select>
        </div>

        {period === 'month' && (
            <div style={{ minWidth: '165px', flex: '1 1 165px' }}>
                <label style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px' }}>
                    Select Month
                </label>
                <input
                    type="month"
                    className="input-field"
                    value={selectedMonth}
                    onChange={(e) => onMonthChange(e.target.value)}
                    style={{ minHeight: '38px', fontSize: 'var(--font-size-sm)' }}
                />
            </div>
        )}

        {period === 'custom' && (
            <>
                <div style={{ minWidth: '150px', flex: '1 1 150px' }}>
                    <label style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px' }}>
                        From
                    </label>
                    <input
                        type="date"
                        className="input-field"
                        value={startDate}
                        onChange={(e) => onStartDateChange(e.target.value)}
                        style={{ minHeight: '38px', fontSize: 'var(--font-size-sm)' }}
                    />
                </div>
                <div style={{ minWidth: '150px', flex: '1 1 150px' }}>
                    <label style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px' }}>
                        To
                    </label>
                    <input
                        type="date"
                        className="input-field"
                        value={endDate}
                        onChange={(e) => onEndDateChange(e.target.value)}
                        style={{ minHeight: '38px', fontSize: 'var(--font-size-sm)' }}
                    />
                </div>
            </>
        )}
    </div>
);


/* ─── Tab 2: Item Sales Frequency ─── */
const ItemSalesFrequencyTab = ({ sales, inventory }) => {
    const [period, setPeriod] = useState('this_month');
    const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthInputValue());
    const [startDate, setStartDate] = useState(getTodayInputValue());
    const [endDate, setEndDate] = useState(getTodayInputValue());
    const [searchTerm, setSearchTerm] = useState('');
    const [sortBy, setSortBy] = useState('units'); // 'units' | 'frequency' | 'revenue'

    const periodLabel = getPeriodLabel(period, selectedMonth, startDate, endDate);

    const periodSales = useMemo(
        () => filterSalesByPeriod(sales, period, selectedMonth, startDate, endDate),
        [sales, period, selectedMonth, startDate, endDate]
    );

    const allFrequencyItems = useMemo(() => {
        const items = aggregateItemFrequency(periodSales, inventory);
        return items.sort((a, b) => {
            if (sortBy === 'frequency') {
                return b.timesSold - a.timesSold || b.unitsSold - a.unitsSold;
            }
            if (sortBy === 'revenue') {
                return b.revenue - a.revenue || b.unitsSold - a.unitsSold;
            }
            return b.unitsSold - a.unitsSold || b.timesSold - a.timesSold;
        });
    }, [periodSales, inventory, sortBy]);

    const filteredItems = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return allFrequencyItems;
        return allFrequencyItems.filter(item =>
            item.name.toLowerCase().includes(q) ||
            item.genericName.toLowerCase().includes(q) ||
            item.category.toLowerCase().includes(q)
        );
    }, [allFrequencyItems, searchTerm]);

    const totalUnits = useMemo(() => allFrequencyItems.reduce((sum, i) => sum + i.unitsSold, 0), [allFrequencyItems]);
    const totalRevenue = useMemo(() => allFrequencyItems.reduce((sum, i) => sum + i.revenue, 0), [allFrequencyItems]);
    const topItem = allFrequencyItems[0] || null;
    const maxMetricVal = useMemo(() => {
        if (!allFrequencyItems.length) return 1;
        if (sortBy === 'frequency') return Math.max(...allFrequencyItems.map(i => i.timesSold), 1);
        if (sortBy === 'revenue') return Math.max(...allFrequencyItems.map(i => i.revenue), 1);
        return Math.max(...allFrequencyItems.map(i => i.unitsSold), 1);
    }, [allFrequencyItems, sortBy]);

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
            {/* Filter Card */}
            <div className="card" style={{ padding: 'var(--space-4)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 'var(--space-2)' }}>
                    <div>
                        <h3 style={{ fontWeight: 700, fontSize: 'var(--font-size-base)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <BarChart3 size={18} color="var(--color-primary)" /> Item Sales Frequency
                        </h3>
                        <p className="text-muted" style={{ fontSize: 'var(--font-size-xs)' }}>
                            Showing sales frequency for <strong>{periodLabel}</strong> ({periodSales.length} transaction{periodSales.length !== 1 ? 's' : ''})
                        </p>
                    </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 'var(--space-3)', alignItems: 'end' }}>
                    <PeriodControls
                        period={period}
                        onPeriodChange={setPeriod}
                        selectedMonth={selectedMonth}
                        onMonthChange={setSelectedMonth}
                        startDate={startDate}
                        onStartDateChange={setStartDate}
                        endDate={endDate}
                        onEndDateChange={setEndDate}
                    />

                    <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                        <div style={{ flex: '1 1 180px' }}>
                            <label style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px' }}>
                                Search Medicine
                            </label>
                            <div style={{ position: 'relative' }}>
                                <Search size={15} className="text-muted" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                                <input
                                    type="search"
                                    className="input-field"
                                    placeholder="Name, generic, or category..."
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    style={{ minHeight: '38px', fontSize: 'var(--font-size-sm)', paddingLeft: '32px' }}
                                />
                            </div>
                        </div>

                        <div style={{ minWidth: '165px', flex: '0 1 180px' }}>
                            <label style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px' }}>
                                Rank By
                            </label>
                            <select
                                className="input-field"
                                value={sortBy}
                                onChange={(e) => setSortBy(e.target.value)}
                                style={{ minHeight: '38px', fontSize: 'var(--font-size-sm)' }}
                            >
                                <option value="units">Units Sold (Most)</option>
                                <option value="frequency">Times Ordered (Frequency)</option>
                                <option value="revenue">Revenue (Highest)</option>
                            </select>
                        </div>
                    </div>
                </div>
            </div>

            {/* Summary KPIs */}
            <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))',
                gap: 'var(--space-4)'
            }}>
                <MetricCard
                    title="Most Sold Item"
                    value={topItem?.name || 'N/A'}
                    icon={TrendingUp}
                    color="green"
                    subtext={topItem ? `${topItem.unitsSold} units · ${topItem.timesSold} order${topItem.timesSold !== 1 ? 's' : ''}` : 'No sales in period'}
                />
                <MetricCard
                    title="Unique Items Sold"
                    value={allFrequencyItems.length}
                    icon={Package}
                    color="blue"
                    subtext={`Distinct products in period`}
                />
                <MetricCard
                    title="Total Units Sold"
                    value={totalUnits.toLocaleString()}
                    icon={Activity}
                    color="purple"
                    subtext={`Across ${periodSales.length} sale${periodSales.length !== 1 ? 's' : ''}`}
                />
                <MetricCard
                    title="Item Sales Revenue"
                    value={formatCurrency(totalRevenue)}
                    icon={DollarSign}
                    color="orange"
                    subtext={periodLabel}
                />
            </div>

            {/* Ranked Table */}
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                {filteredItems.length === 0 ? (
                    <div className="text-muted" style={{ padding: '3rem 1rem', textAlign: 'center' }}>
                        <Package size={38} style={{ opacity: 0.2, marginBottom: 'var(--space-2)' }} />
                        <p>No items were sold during <strong>{periodLabel}</strong>{searchTerm ? ` matching "${searchTerm}"` : ''}.</p>
                    </div>
                ) : (
                    <div className="table-responsive">
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
                            <thead>
                                <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-app)', textAlign: 'left' }}>
                                    <th style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, width: '60px' }}>Rank</th>
                                    <th style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Medicine / Item</th>
                                    <th style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Category</th>
                                    <th style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Times Sold</th>
                                    <th style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Units Sold</th>
                                    <th style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, minWidth: '160px' }}>Share</th>
                                    <th style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Revenue</th>
                                    <th style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Last Sold</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredItems.map((item, idx) => {
                                    const currentVal = sortBy === 'frequency'
                                        ? item.timesSold
                                        : sortBy === 'revenue'
                                            ? item.revenue
                                            : item.unitsSold;
                                    const barPct = Math.round((currentVal / maxMetricVal) * 100);
                                    const sharePct = totalUnits > 0 ? ((item.unitsSold / totalUnits) * 100).toFixed(1) : '0.0';
                                    const isTop = idx === 0 && !searchTerm;

                                    return (
                                        <tr
                                            key={item.key}
                                            style={{
                                                borderBottom: '1px solid var(--color-border)',
                                                backgroundColor: isTop ? 'rgba(13, 148, 136, 0.05)' : 'transparent',
                                            }}
                                        >
                                            <td style={{ padding: '0.8rem 1rem' }}>
                                                <span style={{
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'center',
                                                    minWidth: '28px',
                                                    padding: '2px 8px',
                                                    borderRadius: 'var(--radius-full)',
                                                    fontSize: '0.75rem',
                                                    fontWeight: 700,
                                                    backgroundColor: isTop ? 'var(--color-primary)' : 'var(--color-bg-app)',
                                                    color: isTop ? '#ffffff' : 'var(--color-text-muted)',
                                                }}>
                                                    #{idx + 1}
                                                </span>
                                            </td>
                                            <td style={{ padding: '0.8rem 1rem' }}>
                                                <div style={{ fontWeight: 600, color: 'var(--color-text-main)' }}>{item.name}</div>
                                                {item.genericName && (
                                                    <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{item.genericName}</div>
                                                )}
                                            </td>
                                            <td style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)' }}>{item.category}</td>
                                            <td style={{ padding: '0.8rem 1rem', textAlign: 'right', fontWeight: sortBy === 'frequency' ? 800 : 600 }}>
                                                {item.timesSold} <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>order{item.timesSold !== 1 ? 's' : ''}</span>
                                            </td>
                                            <td style={{ padding: '0.8rem 1rem', textAlign: 'right', fontWeight: sortBy === 'units' ? 800 : 600, color: 'var(--color-primary)' }}>
                                                {item.unitsSold.toLocaleString()} <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontWeight: 400 }}>{item.unit}</span>
                                            </td>
                                            <td style={{ padding: '0.8rem 1rem' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    <div style={{
                                                        flex: 1,
                                                        height: '8px',
                                                        borderRadius: 'var(--radius-full)',
                                                        backgroundColor: 'var(--color-bg-app)',
                                                        overflow: 'hidden',
                                                    }}>
                                                        <div style={{
                                                            width: `${barPct}%`,
                                                            height: '100%',
                                                            borderRadius: 'var(--radius-full)',
                                                            backgroundColor: 'var(--color-primary)',
                                                            transition: 'width 0.25s ease',
                                                        }} />
                                                    </div>
                                                    <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', minWidth: '40px', textAlign: 'right' }}>
                                                        {sharePct}%
                                                    </span>
                                                </div>
                                            </td>
                                            <td style={{ padding: '0.8rem 1rem', textAlign: 'right', fontWeight: sortBy === 'revenue' ? 800 : 600 }}>
                                                {formatCurrency(item.revenue)}
                                            </td>
                                            <td style={{ padding: '0.8rem 1rem', color: 'var(--color-text-muted)', fontSize: '0.8rem', whiteSpace: 'nowrap' }}>
                                                {item.lastSoldDate
                                                    ? item.lastSoldDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                                                    : '—'}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};


/* ─── Modal: Monthly Sales Items (shown when clicking "Monthly Sales" tile) ─── */
const MonthlySalesModal = ({ isOpen, onClose, monthLabel, monthlySales, inventory }) => {
    const [viewMode, setViewMode] = useState('grouped'); // 'grouped' | 'entries'
    const [searchTerm, setSearchTerm] = useState('');

    useEffect(() => {
        if (!isOpen) return;
        const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [isOpen, onClose]);

    const groupedItems = useMemo(() => {
        return aggregateItemFrequency(monthlySales, inventory)
            .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue);
    }, [monthlySales, inventory]);

    const lineItems = useMemo(() => {
        const rows = [];
        [...monthlySales]
            .sort((a, b) => new Date(b.date) - new Date(a.date))
            .forEach(sale => {
                (sale.details || []).forEach((item, idx) => {
                    const qty = Number(item.quantity) || 0;
                    const price = Number(item.price) || 0;
                    rows.push({
                        rowKey: `${sale.id}-${idx}`,
                        saleId: sale.id,
                        date: parseSaleDate(sale.date),
                        staffName: sale.staffName || 'Unattributed',
                        customer: sale.buyerDetails?.name || 'Cash Customer',
                        name: item.name || 'Unknown Item',
                        quantity: qty,
                        price,
                        subtotal: qty * price,
                    });
                });
            });
        return rows;
    }, [monthlySales]);

    const q = searchTerm.trim().toLowerCase();
    const filteredGrouped = q
        ? groupedItems.filter(i => i.name.toLowerCase().includes(q) || i.genericName.toLowerCase().includes(q) || i.category.toLowerCase().includes(q))
        : groupedItems;
    const filteredEntries = q
        ? lineItems.filter(r => r.name.toLowerCase().includes(q) || r.staffName.toLowerCase().includes(q) || String(r.saleId).includes(q))
        : lineItems;

    const totalRevenue = monthlySales.reduce((acc, s) => acc + (Number(s.total) || 0), 0);
    const totalUnits = lineItems.reduce((acc, r) => acc + r.quantity, 0);

    if (!isOpen) return null;

    return (
        <div
            onClick={onClose}
            style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(15, 23, 42, 0.55)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem',
                zIndex: 1100,
                backdropFilter: 'blur(2px)',
            }}
        >
            <div
                className="card"
                onClick={(e) => e.stopPropagation()}
                style={{
                    width: '100%',
                    maxWidth: '900px',
                    maxHeight: '90dvh',
                    display: 'flex',
                    flexDirection: 'column',
                    padding: 0,
                    overflow: 'hidden',
                    animation: 'fadeIn 0.18s ease-out',
                }}
            >
                {/* Modal Header */}
                <div style={{
                    padding: 'var(--space-4) var(--space-5)',
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    backgroundColor: 'var(--color-bg-app)',
                    flexShrink: 0,
                }}>
                    <div>
                        <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Calendar size={18} color="var(--color-primary)" /> Items Sold — {monthLabel}
                        </h3>
                        <p className="text-muted" style={{ fontSize: 'var(--font-size-xs)' }}>
                            Only items sold during {monthLabel} are displayed below.
                        </p>
                    </div>
                    <button onClick={onClose} className="btn-icon" aria-label="Close modal">
                        <X size={20} />
                    </button>
                </div>

                {/* Mini Stats */}
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                    gap: 'var(--space-3)',
                    padding: 'var(--space-4) var(--space-5)',
                    borderBottom: '1px solid var(--color-border)',
                    flexShrink: 0,
                }}>
                    <MiniStat label="Monthly Revenue" value={formatCurrency(totalRevenue)} />
                    <MiniStat label="Transactions" value={monthlySales.length} />
                    <MiniStat label="Units Sold" value={totalUnits.toLocaleString()} />
                    <MiniStat label="Unique Items" value={groupedItems.length} />
                </div>

                {/* Controls */}
                <div style={{
                    padding: 'var(--space-3) var(--space-5)',
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 'var(--space-3)',
                    flexShrink: 0,
                }}>
                    <div style={{ display: 'inline-flex', gap: '4px', padding: '3px', background: 'var(--color-bg-app)', borderRadius: 'var(--radius-md)' }}>
                        <button
                            onClick={() => setViewMode('grouped')}
                            style={{
                                padding: '6px 12px',
                                fontSize: 'var(--font-size-xs)',
                                fontWeight: 600,
                                borderRadius: 'var(--radius-sm)',
                                backgroundColor: viewMode === 'grouped' ? 'var(--color-primary)' : 'transparent',
                                color: viewMode === 'grouped' ? '#ffffff' : 'var(--color-text-muted)',
                                border: 'none',
                                cursor: 'pointer',
                            }}
                        >
                            By Item ({groupedItems.length})
                        </button>
                        <button
                            onClick={() => setViewMode('entries')}
                            style={{
                                padding: '6px 12px',
                                fontSize: 'var(--font-size-xs)',
                                fontWeight: 600,
                                borderRadius: 'var(--radius-sm)',
                                backgroundColor: viewMode === 'entries' ? 'var(--color-primary)' : 'transparent',
                                color: viewMode === 'entries' ? '#ffffff' : 'var(--color-text-muted)',
                                border: 'none',
                                cursor: 'pointer',
                            }}
                        >
                            All Line Items ({lineItems.length})
                        </button>
                    </div>

                    <div style={{ position: 'relative', flex: '1 1 220px', maxWidth: '300px' }}>
                        <Search size={15} className="text-muted" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }} />
                        <input
                            type="search"
                            className="input-field"
                            placeholder="Filter items..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            style={{ minHeight: '36px', fontSize: 'var(--font-size-sm)', paddingLeft: '32px' }}
                        />
                    </div>
                </div>

                {/* Content */}
                <div style={{ overflowY: 'auto', flex: 1 }}>
                    {monthlySales.length === 0 ? (
                        <div className="text-muted" style={{ padding: '3rem', textAlign: 'center' }}>
                            No items sold in {monthLabel} yet.
                        </div>
                    ) : viewMode === 'grouped' ? (
                        <div className="table-responsive">
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-app)', textAlign: 'left' }}>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>#</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Medicine / Item</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Category</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Times Sold</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Units Sold</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Revenue</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredGrouped.map((item, idx) => (
                                        <tr key={item.key} style={{ borderBottom: '1px solid var(--color-border)' }}>
                                            <td style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)' }}>{idx + 1}</td>
                                            <td style={{ padding: '0.7rem 1rem' }}>
                                                <div style={{ fontWeight: 600 }}>{item.name}</div>
                                                {item.genericName && <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>{item.genericName}</div>}
                                            </td>
                                            <td style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)' }}>{item.category}</td>
                                            <td style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>{item.timesSold}</td>
                                            <td style={{ padding: '0.7rem 1rem', textAlign: 'right', fontWeight: 700, color: 'var(--color-primary)' }}>{item.unitsSold} {item.unit}</td>
                                            <td style={{ padding: '0.7rem 1rem', textAlign: 'right', fontWeight: 700 }}>{formatCurrency(item.revenue)}</td>
                                        </tr>
                                    ))}
                                    {filteredGrouped.length === 0 && (
                                        <tr>
                                            <td colSpan="6" style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                                                No matching items found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--font-size-sm)' }}>
                                <thead>
                                    <tr style={{ borderBottom: '1px solid var(--color-border)', backgroundColor: 'var(--color-bg-app)', textAlign: 'left' }}>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Date</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Sale #</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Medicine / Item</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600 }}>Staff</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Qty</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Unit Price</th>
                                        <th style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', fontWeight: 600, textAlign: 'right' }}>Subtotal</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {filteredEntries.map(row => (
                                        <tr key={row.rowKey} style={{ borderBottom: '1px solid var(--color-border)' }}>
                                            <td style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)', whiteSpace: 'nowrap' }}>
                                                {row.date ? row.date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                                            </td>
                                            <td style={{ padding: '0.7rem 1rem', fontWeight: 600 }}>#{row.saleId}</td>
                                            <td style={{ padding: '0.7rem 1rem', fontWeight: 600 }}>{row.name}</td>
                                            <td style={{ padding: '0.7rem 1rem', color: 'var(--color-text-muted)' }}>{row.staffName}</td>
                                            <td style={{ padding: '0.7rem 1rem', textAlign: 'right' }}>{row.quantity}</td>
                                            <td style={{ padding: '0.7rem 1rem', textAlign: 'right', color: 'var(--color-text-muted)' }}>{formatCurrency(row.price)}</td>
                                            <td style={{ padding: '0.7rem 1rem', textAlign: 'right', fontWeight: 700, color: 'var(--color-primary)' }}>{formatCurrency(row.subtotal)}</td>
                                        </tr>
                                    ))}
                                    {filteredEntries.length === 0 && (
                                        <tr>
                                            <td colSpan="7" style={{ padding: '2rem', textAlign: 'center', color: 'var(--color-text-muted)' }}>
                                                No matching line items found.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div style={{
                    padding: 'var(--space-3) var(--space-5)',
                    borderTop: '1px solid var(--color-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 'var(--space-3)',
                    backgroundColor: 'var(--color-bg-app)',
                    flexShrink: 0,
                }}>
                    <span className="text-muted" style={{ fontSize: 'var(--font-size-xs)' }}>
                        Exports an MS Excel (.xlsx) file with By Item Summary & All Line Items sheets{q ? ' (filtered)' : ''}.
                    </span>
                    <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
                        <button className="btn btn-outline" onClick={onClose}>Close</button>
                        <button
                            className="btn btn-primary"
                            disabled={filteredGrouped.length === 0 && filteredEntries.length === 0}
                            onClick={() => exportMonthlySalesToExcel({
                                monthLabel,
                                groupedItems: filteredGrouped,
                                lineItems: filteredEntries,
                                isFiltered: Boolean(q),
                            })}
                            style={{ fontWeight: 700 }}
                        >
                            <Download size={16} /> Download Excel (.xlsx)
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};


/* ─── Modal: Export Staff Sales to MS Excel (.xlsx) ─── */
const ExportStaffSalesModal = ({ isOpen, onClose, staffList, allSales, initialStaffId }) => {
    const [selectedStaffId, setSelectedStaffId] = useState(initialStaffId || 'all');
    const [period, setPeriod] = useState('this_month');
    const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthInputValue());
    const [startDate, setStartDate] = useState(getTodayInputValue());
    const [endDate, setEndDate] = useState(getTodayInputValue());

    useEffect(() => {
        if (!isOpen) return;
        const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [isOpen, onClose]);

    const staffSalesPool = useMemo(() => {
        if (selectedStaffId === 'all') return allSales;
        const found = staffList.find(s => s.staffId === selectedStaffId);
        return found ? found.sales : [];
    }, [selectedStaffId, staffList, allSales]);

    const filteredSales = useMemo(
        () => filterSalesByPeriod(staffSalesPool, period, selectedMonth, startDate, endDate),
        [staffSalesPool, period, selectedMonth, startDate, endDate]
    );

    const periodLabel = getPeriodLabel(period, selectedMonth, startDate, endDate);
    const staffLabel = selectedStaffId === 'all'
        ? 'All Staff'
        : (staffList.find(s => s.staffId === selectedStaffId)?.staffName || 'Staff');

    const previewTotal = useMemo(
        () => filteredSales.reduce((acc, s) => acc + (Number(s.total) || 0), 0),
        [filteredSales]
    );
    const previewUnits = useMemo(
        () => filteredSales.reduce(
            (acc, s) => acc + (s.details || []).reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
            0
        ),
        [filteredSales]
    );

    const handleDownload = () => {
        if (filteredSales.length === 0) return;
        exportStaffSalesToExcel({
            staffName: staffLabel,
            sales: filteredSales,
            periodLabel,
        });
        onClose();
    };

    if (!isOpen) return null;

    return (
        <div
            onClick={onClose}
            style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(15, 23, 42, 0.55)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '1rem',
                zIndex: 1100,
                backdropFilter: 'blur(2px)',
            }}
        >
            <div
                className="card"
                onClick={(e) => e.stopPropagation()}
                style={{
                    width: '100%',
                    maxWidth: '540px',
                    padding: 0,
                    overflow: 'hidden',
                    animation: 'fadeIn 0.18s ease-out',
                }}
            >
                <div style={{
                    padding: 'var(--space-4) var(--space-5)',
                    borderBottom: '1px solid var(--color-border)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    backgroundColor: 'var(--color-bg-app)',
                }}>
                    <div>
                        <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <Download size={18} color="var(--color-primary)" /> Export Staff Sales (Excel)
                        </h3>
                        <p className="text-muted" style={{ fontSize: 'var(--font-size-xs)' }}>
                            Downloads an MS Excel (.xlsx) workbook with Summary & Items Sold sheets.
                        </p>
                    </div>
                    <button onClick={onClose} className="btn-icon" aria-label="Close modal">
                        <X size={20} />
                    </button>
                </div>

                <div style={{ padding: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
                    <div>
                        <label style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-muted)', marginBottom: '4px' }}>
                            Staff Member
                        </label>
                        <select
                            className="input-field"
                            value={selectedStaffId}
                            onChange={(e) => setSelectedStaffId(e.target.value)}
                            style={{ minHeight: '40px', fontSize: 'var(--font-size-sm)' }}
                        >
                            <option value="all">All Staff Members</option>
                            {staffList.map(staff => (
                                <option key={staff.staffId} value={staff.staffId}>
                                    {staff.staffName} ({staff.transactionCount} sale{staff.transactionCount !== 1 ? 's' : ''})
                                </option>
                            ))}
                        </select>
                    </div>

                    <PeriodControls
                        period={period}
                        onPeriodChange={setPeriod}
                        selectedMonth={selectedMonth}
                        onMonthChange={setSelectedMonth}
                        startDate={startDate}
                        onStartDateChange={setStartDate}
                        endDate={endDate}
                        onEndDateChange={setEndDate}
                    />

                    {/* Preview Summary */}
                    <div style={{
                        backgroundColor: 'var(--color-bg-app)',
                        border: '1px solid var(--color-border)',
                        borderRadius: 'var(--radius-md)',
                        padding: 'var(--space-4)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 'var(--space-2)',
                    }}>
                        <p style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--color-text-muted)' }}>
                            Export Preview — {staffLabel} ({periodLabel})
                        </p>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 'var(--space-2)' }}>
                            <div>
                                <p className="text-muted" style={{ fontSize: '0.7rem' }}>Transactions</p>
                                <p style={{ fontWeight: 800, fontSize: 'var(--font-size-base)' }}>{filteredSales.length}</p>
                            </div>
                            <div>
                                <p className="text-muted" style={{ fontSize: '0.7rem' }}>Units Sold</p>
                                <p style={{ fontWeight: 800, fontSize: 'var(--font-size-base)' }}>{previewUnits}</p>
                            </div>
                            <div>
                                <p className="text-muted" style={{ fontSize: '0.7rem' }}>Total Revenue</p>
                                <p style={{ fontWeight: 800, fontSize: 'var(--font-size-base)', color: 'var(--color-primary)' }}>{formatCurrency(previewTotal)}</p>
                            </div>
                        </div>
                        {filteredSales.length === 0 && (
                            <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-error)', marginTop: '4px' }}>
                                No sales found for this staff member and period.
                            </p>
                        )}
                    </div>
                </div>

                <div style={{
                    padding: 'var(--space-3) var(--space-5)',
                    borderTop: '1px solid var(--color-border)',
                    display: 'flex',
                    justifyContent: 'flex-end',
                    gap: 'var(--space-3)',
                    backgroundColor: 'var(--color-bg-app)',
                }}>
                    <button className="btn btn-outline" onClick={onClose}>Cancel</button>
                    <button
                        className="btn btn-primary"
                        disabled={filteredSales.length === 0}
                        onClick={handleDownload}
                        style={{ fontWeight: 700 }}
                    >
                        <Download size={16} /> Download Excel (.xlsx)
                    </button>
                </div>
            </div>
        </div>
    );
};


/* ─── Staff Summary Card (for overview grid) ─── */
const StaffSummaryCard = ({ staff, onClick }) => (
    <div
        className="card"
        onClick={onClick}
        style={{
            padding: 'var(--space-4)',
            cursor: 'pointer',
            display: 'flex',
            flexDirection: 'column',
            gap: 'var(--space-3)',
            transition: 'transform var(--transition-fast), box-shadow var(--transition-fast), border-color var(--transition-fast)',
        }}
        onMouseEnter={(e) => {
            e.currentTarget.style.transform = 'translateY(-2px)';
            e.currentTarget.style.boxShadow = 'var(--shadow-md)';
            e.currentTarget.style.borderColor = 'var(--color-primary)';
        }}
        onMouseLeave={(e) => {
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = 'var(--shadow-sm)';
            e.currentTarget.style.borderColor = 'var(--color-border)';
        }}
    >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
                <div style={{
                    width: '40px', height: '40px', borderRadius: 'var(--radius-full)',
                    background: 'var(--color-primary-light)',
                    color: 'var(--color-primary)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontWeight: 800, fontSize: 'var(--font-size-base)',
                    flexShrink: 0
                }}>
                    {staff.staffName.charAt(0).toUpperCase()}
                </div>
                <div>
                    <p style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)' }}>{staff.staffName}</p>
                    <p className="text-muted" style={{ fontSize: 'var(--font-size-xs)' }}>
                        {staff.transactionCount} sale{staff.transactionCount !== 1 ? 's' : ''}
                    </p>
                </div>
            </div>
            <Eye size={16} className="text-muted" />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-2)' }}>
            <div style={{ background: 'var(--color-bg-app)', borderRadius: 'var(--radius-sm)', padding: '8px 10px' }}>
                <p style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Today</p>
                <p style={{ fontWeight: 800, fontSize: 'var(--font-size-sm)', color: 'var(--color-success)' }}>{formatCurrency(staff.todaySales)}</p>
            </div>
            <div style={{ background: 'var(--color-bg-app)', borderRadius: 'var(--radius-sm)', padding: '8px 10px' }}>
                <p style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>All Time</p>
                <p style={{ fontWeight: 800, fontSize: 'var(--font-size-sm)', color: 'var(--color-primary)' }}>{formatCurrency(staff.totalSales)}</p>
            </div>
        </div>
    </div>
);


/* ─── Mini stat display for drill-down header ─── */
const MiniStat = ({ label, value, sub }) => (
    <div style={{
        background: 'var(--color-bg-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-md)',
        padding: '10px 14px'
    }}>
        <p style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '2px' }}>{label}</p>
        <p style={{ fontWeight: 800, fontSize: 'var(--font-size-base)', color: 'var(--color-primary)' }}>{value}</p>
        {sub && <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>{sub}</p>}
    </div>
);


/* ─── Expanded item detail panel ─── */
const AdminSaleDetailPanel = ({ sale }) => (
    <div style={{
        margin: '0 1rem 0.75rem 1rem',
        padding: 'var(--space-4)',
        background: 'var(--color-bg-app)',
        borderRadius: 'var(--radius-md)',
        border: '1px solid var(--color-border)',
        animation: 'slideDown 0.15s ease-out'
    }}>
        <p style={{
            fontWeight: 600, fontSize: 'var(--font-size-xs)',
            textTransform: 'uppercase', color: 'var(--color-text-muted)',
            letterSpacing: '0.04em', marginBottom: 'var(--space-3)'
        }}>
            <Package size={13} style={{ verticalAlign: '-2px', marginRight: '4px' }} />
            Items in Sale #{sale.id}
        </p>
        <table style={{ width: '100%', fontSize: 'var(--font-size-sm)', borderCollapse: 'collapse' }}>
            <thead>
                <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'left', fontWeight: 600, color: 'var(--color-text-muted)', fontSize: 'var(--font-size-xs)' }}>Product</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center', fontWeight: 600, color: 'var(--color-text-muted)', fontSize: 'var(--font-size-xs)' }}>Qty</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600, color: 'var(--color-text-muted)', fontSize: 'var(--font-size-xs)' }}>Unit Price</th>
                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600, color: 'var(--color-text-muted)', fontSize: 'var(--font-size-xs)' }}>Subtotal</th>
                </tr>
            </thead>
            <tbody>
                {sale.details.map((item, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--color-border)' }}>
                        <td style={{ padding: '0.5rem 0.75rem', fontWeight: 500 }}>{item.name}</td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>{item.quantity}</td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', color: 'var(--color-text-muted)' }}>{formatCurrency(item.price)}</td>
                        <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600, color: 'var(--color-primary)' }}>{formatCurrency(item.price * item.quantity)}</td>
                    </tr>
                ))}
            </tbody>
            <tfoot>
                <tr>
                    <td colSpan="3" style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 700 }}>Total:</td>
                    <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: 800, color: 'var(--color-primary)', fontSize: 'var(--font-size-base)' }}>{formatCurrency(sale.total)}</td>
                </tr>
            </tfoot>
        </table>
    </div>
);


/* ─── Metric card (existing pattern, preserved) ─── */
const MetricCard = ({ title, value, icon: Icon, color, subtext, isAlert, onClick }) => {
    const colorMap = {
        blue: { bg: 'rgba(59, 130, 246, 0.12)', text: '#3b82f6' },
        green: { bg: 'rgba(34, 197, 94, 0.12)', text: '#22c55e' },
        orange: { bg: 'rgba(249, 115, 22, 0.12)', text: '#f97316' },
        purple: { bg: 'rgba(168, 85, 247, 0.12)', text: '#a855f7' },
    };

    const theme = colorMap[color] || colorMap.blue;
    const isClickable = Boolean(onClick);

    return (
        <div
            className="card"
            onClick={onClick}
            style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                cursor: isClickable ? 'pointer' : 'default',
                transition: 'transform var(--transition-fast), box-shadow var(--transition-fast)',
                minHeight: '120px'
            }}
            onMouseEnter={(e) => {
                if (!isClickable) return;
                e.currentTarget.style.transform = 'translateY(-2px)';
                e.currentTarget.style.boxShadow = 'var(--shadow-md)';
            }}
            onMouseLeave={(e) => {
                if (!isClickable) return;
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = 'var(--shadow-sm)';
            }}
        >
            <div style={{ overflow: 'hidden', paddingRight: 'var(--space-2)' }}>
                <p className="text-muted" style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: '0.25rem' }}>{title}</p>
                <h3 style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, color: isAlert ? 'var(--color-error)' : 'var(--color-text-main)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {value}
                </h3>
                <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginTop: '0.4rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{subtext}</p>
            </div>
            <div style={{
                padding: '0.65rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: theme.bg,
                color: theme.text,
                flexShrink: 0
            }}>
                <Icon size={22} />
            </div>
        </div>
    );
};

export default Dashboard;
