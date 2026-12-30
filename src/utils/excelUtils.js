import * as XLSX from 'xlsx';

/**
 * Generates and downloads an Excel file (.xlsx) from the inventory array.
 * @param {Array} inventory - The array of inventory objects.
 */
export const exportInventoryToExcel = (inventory) => {
    // Map internal keys to human-readable Excel column headers
    const exportData = inventory.map(item => ({
        'Brand / Product Name': item.name || '',
        'Generic Name': item.genericName || item.generic_name || '',
        'Category': item.category || '',
        'Dispensing Unit': item.unit || 'pcs',
        'Stock': item.stock || 0,
        'Min Stock Alert': item.minStock ?? item.min_stock ?? 10,
        'Price (₵)': item.price || 0,
        'Expiry Date': item.expiryDate || item.expiry_date || '',
        'Received Date': item.receivedDate || item.received_date || ''
    }));

    // Create a worksheet and a workbook
    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Inventory');

    // Generate buffer and trigger download
    XLSX.writeFile(workbook, 'Inventory_Export.xlsx');
};

/**
 * Generates and downloads an Excel workbook (.xlsx) of sales for a staff member (or all staff).
 * Includes two sheets: "Sales Summary" (per transaction) and "Items Sold" (per line item).
 */
export const exportStaffSalesToExcel = ({ staffName = 'All_Staff', sales = [], periodLabel = 'All Time' }) => {
    const sortedSales = [...sales].sort((a, b) => new Date(b.date) - new Date(a.date));

    const summaryRows = sortedSales.map(sale => {
        const d = new Date(sale.date);
        const validDate = !Number.isNaN(d.getTime());
        return {
            'Sale #': sale.id,
            'Date': validDate ? d.toLocaleDateString('en-GB') : '',
            'Time': validDate ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '',
            'Staff Member': sale.staffName || 'Unattributed',
            'Customer': sale.buyerDetails?.name || 'Cash Customer',
            'Customer Contact': sale.buyerDetails?.address || '',
            'Items Count': Number(sale.items) || (sale.details?.length || 0),
            'Total (₵)': Number((Number(sale.total) || 0).toFixed(2)),
        };
    });

    const grandTotal = summaryRows.reduce((sum, row) => sum + (row['Total (₵)'] || 0), 0);
    const totalLineItems = summaryRows.reduce((sum, row) => sum + (row['Items Count'] || 0), 0);

    summaryRows.push({
        'Sale #': '',
        'Date': 'TOTAL',
        'Time': '',
        'Staff Member': `${sortedSales.length} transaction(s)`,
        'Customer': '',
        'Customer Contact': periodLabel,
        'Items Count': totalLineItems,
        'Total (₵)': Number(grandTotal.toFixed(2)),
    });

    const itemRows = [];
    let totalUnits = 0;
    let totalItemRevenue = 0;

    sortedSales.forEach(sale => {
        const d = new Date(sale.date);
        const validDate = !Number.isNaN(d.getTime());
        const dateStr = validDate ? d.toLocaleDateString('en-GB') : '';
        (sale.details || []).forEach(item => {
            const qty = Number(item.quantity) || 0;
            const unitPrice = Number(item.price) || 0;
            const subtotal = qty * unitPrice;
            totalUnits += qty;
            totalItemRevenue += subtotal;
            itemRows.push({
                'Sale #': sale.id,
                'Date': dateStr,
                'Staff Member': sale.staffName || 'Unattributed',
                'Customer': sale.buyerDetails?.name || 'Cash Customer',
                'Product': item.name || 'Unknown Item',
                'Quantity': qty,
                'Unit Price (₵)': Number(unitPrice.toFixed(2)),
                'Subtotal (₵)': Number(subtotal.toFixed(2)),
            });
        });
    });

    itemRows.push({
        'Sale #': '',
        'Date': 'TOTAL',
        'Staff Member': '',
        'Customer': '',
        'Product': periodLabel,
        'Quantity': totalUnits,
        'Unit Price (₵)': '',
        'Subtotal (₵)': Number(totalItemRevenue.toFixed(2)),
    });

    const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
    summarySheet['!cols'] = [
        { wch: 10 },
        { wch: 13 },
        { wch: 9 },
        { wch: 22 },
        { wch: 22 },
        { wch: 24 },
        { wch: 12 },
        { wch: 14 },
    ];

    const itemsSheet = XLSX.utils.json_to_sheet(itemRows);
    itemsSheet['!cols'] = [
        { wch: 10 },
        { wch: 13 },
        { wch: 22 },
        { wch: 22 },
        { wch: 30 },
        { wch: 10 },
        { wch: 15 },
        { wch: 15 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'Sales Summary');
    XLSX.utils.book_append_sheet(workbook, itemsSheet, 'Items Sold');

    const safeStaff = String(staffName).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Staff';
    const safePeriod = String(periodLabel).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'All_Time';
    XLSX.writeFile(workbook, `Sales_${safeStaff}_${safePeriod}.xlsx`);
};

/**
 * Generates and downloads an Excel workbook (.xlsx) for Monthly Sales modal data.
 * Includes two sheets: "By Item Summary" and "All Line Items".
 */
export const exportMonthlySalesToExcel = ({ monthLabel = 'Current Month', groupedItems = [], lineItems = [], isFiltered = false }) => {
    const summaryRows = groupedItems.map((item, idx) => ({
        '#': idx + 1,
        'Medicine / Item': item.name || 'Unknown Item',
        'Generic Name': item.genericName || '',
        'Category': item.category || 'Uncategorized',
        'Times Sold': Number(item.timesSold) || 0,
        'Units Sold': Number(item.unitsSold) || 0,
        'Unit': item.unit || 'pcs',
        'Revenue (₵)': Number((Number(item.revenue) || 0).toFixed(2)),
    }));

    const summaryTotalUnits = summaryRows.reduce((sum, r) => sum + r['Units Sold'], 0);
    const summaryTotalRevenue = summaryRows.reduce((sum, r) => sum + r['Revenue (₵)'], 0);

    summaryRows.push({
        '#': '',
        'Medicine / Item': 'TOTAL',
        'Generic Name': '',
        'Category': isFiltered ? `${monthLabel} (Filtered)` : monthLabel,
        'Times Sold': '',
        'Units Sold': summaryTotalUnits,
        'Unit': '',
        'Revenue (₵)': Number(summaryTotalRevenue.toFixed(2)),
    });

    const entryRows = lineItems.map(row => {
        const d = row.date instanceof Date ? row.date : (row.date ? new Date(row.date) : null);
        const validDate = d && !Number.isNaN(d.getTime());
        return {
            'Sale #': row.saleId,
            'Date': validDate ? d.toLocaleDateString('en-GB') : '',
            'Time': validDate ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '',
            'Staff Member': row.staffName || 'Unattributed',
            'Customer': row.customer || 'Cash Customer',
            'Medicine / Item': row.name || 'Unknown Item',
            'Quantity': Number(row.quantity) || 0,
            'Unit Price (₵)': Number((Number(row.price) || 0).toFixed(2)),
            'Subtotal (₵)': Number((Number(row.subtotal) || 0).toFixed(2)),
        };
    });

    const entryTotalUnits = entryRows.reduce((sum, r) => sum + r['Quantity'], 0);
    const entryTotalRevenue = entryRows.reduce((sum, r) => sum + r['Subtotal (₵)'], 0);

    entryRows.push({
        'Sale #': '',
        'Date': 'TOTAL',
        'Time': '',
        'Staff Member': '',
        'Customer': '',
        'Medicine / Item': isFiltered ? `${monthLabel} (Filtered)` : monthLabel,
        'Quantity': entryTotalUnits,
        'Unit Price (₵)': '',
        'Subtotal (₵)': Number(entryTotalRevenue.toFixed(2)),
    });

    const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
    summarySheet['!cols'] = [
        { wch: 6 },
        { wch: 30 },
        { wch: 24 },
        { wch: 18 },
        { wch: 12 },
        { wch: 12 },
        { wch: 10 },
        { wch: 15 },
    ];

    const entriesSheet = XLSX.utils.json_to_sheet(entryRows);
    entriesSheet['!cols'] = [
        { wch: 10 },
        { wch: 13 },
        { wch: 9 },
        { wch: 20 },
        { wch: 20 },
        { wch: 30 },
        { wch: 10 },
        { wch: 15 },
        { wch: 15 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'By Item Summary');
    XLSX.utils.book_append_sheet(workbook, entriesSheet, 'All Line Items');

    const safeMonth = String(monthLabel).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Monthly';
    const suffix = isFiltered ? '_Filtered' : '';
    XLSX.writeFile(workbook, `Monthly_Sales_${safeMonth}${suffix}.xlsx`);
};

/**
 * Generates and downloads an empty Excel template for importing inventory.
 */
export const downloadImportTemplate = () => {
    const templateData = [
        {
            'Brand / Product Name': 'Example Brand',
            'Generic Name': 'Example Generic',
            'Category': 'Tablet',
            'Dispensing Unit': 'pcs',
            'Stock': 100,
            'Min Stock Alert': 10,
            'Price (₵)': 5.50,
            'Expiry Date': '2025-12-31',
            'Received Date': '2024-01-01'
        }
    ];

    const worksheet = XLSX.utils.json_to_sheet(templateData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Template');

    XLSX.writeFile(workbook, 'Inventory_Import_Template.xlsx');
};

/**
 * Parses an uploaded Excel file (.xlsx or .xls) and maps its rows to an array of product payload objects.
 * @param {File} file - The file uploaded via input.
 * @returns {Promise<Array>} A promise that resolves to an array of product objects ready for insertion.
 */
export const parseExcelImport = (file) => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();

        reader.onload = (e) => {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                
                // Assuming the first sheet holds the data
                const firstSheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[firstSheetName];
                
                // Convert to JSON with headers mapped exactly as they appear in the file
                const rawData = XLSX.utils.sheet_to_json(worksheet);

                // Map human-readable headers back to internal keys
                const mappedData = rawData.map(row => ({
                    name: String(row['Brand / Product Name'] || row['Name'] || '').trim(),
                    genericName: String(row['Generic Name'] || '').trim(),
                    category: String(row['Category'] || '').trim(),
                    unit: String(row['Dispensing Unit'] || row['Unit'] || 'pcs').trim(),
                    stock: Number(row['Stock'] || row['Current Stock'] || 0),
                    minStock: Number(row['Min Stock Alert'] || row['Min Stock'] || 10),
                    price: Number(row['Price (₵)'] || row['Price'] || 0),
                    // Excel dates might come in as strings or numbers; keep it simple assuming string format YYYY-MM-DD
                    expiryDate: row['Expiry Date'] ? String(row['Expiry Date']) : '',
                    receivedDate: row['Received Date'] ? String(row['Received Date']) : new Date().toISOString().split('T')[0]
                })).filter(item => item.name); // Filter out entirely empty rows missing a name

                resolve(mappedData);
            } catch (err) {
                reject(err);
            }
        };

        reader.onerror = (err) => reject(err);
        reader.readAsArrayBuffer(file);
    });
};
