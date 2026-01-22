import React, { useState, useRef, useEffect } from 'react';
import {
    X,
    Database,
    LogIn,
    LayoutDashboard,
    ArrowRight,
    ShoppingCart,
    FileText,
    CreditCard,
    TrendingUp,
    TrendingDown,
    Box,
    Users,
    Percent,
    Tags,
    Calculator,
    ScanBarcode,
    Move,
    ZoomIn,
    ZoomOut
} from 'lucide-react';

/**
 * CUSTOM FLOWCHART ENGINE
 * Since external libraries like ReactFlow are unavailable, we implement a 
 * lightweight SVG+HTML engine to render the interactive diagram.
 */

// --- CONFIGURATION ---
const NODE_WIDTH = 250;
const NODE_HEIGHT = 100;
const CANVAS_WIDTH = 2000;
const CANVAS_HEIGHT = 2000;

// --- STEP DATA (METADATA FOR SIDEBAR) ---
const STEP_DETAILS = {
    // --- LOGIN FLOW ---
    client_login: {
        stepId: "client_login",
        stepName: "Client Login",
        purpose: "Authenticates the business entity.",
        inputs: ["Client ID", "Password"],
        outputs: ["Session Token", "Business Config"],
        linkedMasters: [],
        ledgerImpact: null,
        stockImpact: null,
        connectedSteps: ["user_login"]
    },
    user_login: {
        stepId: "user_login",
        stepName: "User Login",
        purpose: "Authenticates individual user with role-based access.",
        inputs: ["Username", "Password", "Role"],
        outputs: ["User Permissions", "Role Context"],
        linkedMasters: ["User Master"],
        ledgerImpact: null,
        stockImpact: null,
        connectedSteps: ["dashboard"]
    },
    dashboard: {
        stepId: "dashboard",
        stepName: "Dashboard",
        purpose: "Central hub for navigation based on permissions.",
        inputs: ["User Context"],
        outputs: ["Navigation Routes"],
        linkedMasters: [],
        ledgerImpact: null,
        stockImpact: null,
        connectedSteps: ["in_select_vendor", "b2b_select_customer", "pos_scan", "master_dept", "master_cat", "master_item", "master_partner", "master_tax", "master_disc"]
    },

    // --- MASTERS ---
    master_dept: {
        stepId: "master_dept",
        stepName: "Department Master",
        purpose: "Defines high-level grouping of inventory.",
        inputs: ["Dept Name", "Code"],
        outputs: ["Dept ID"],
        ledgerImpact: null,
        stockImpact: null,
        tags: ["Dynamic"]
    },
    master_cat: {
        stepId: "master_cat",
        stepName: "Category Master",
        purpose: "Categorizes items, linked to departments.",
        inputs: ["Category Name", "Dept ID"],
        outputs: ["Category ID"],
        linkedMasters: ["Department Master"],
        tags: ["Linked to Dept"]
    },
    master_tax: {
        stepId: "master_tax",
        stepName: "Tax Master",
        purpose: "Configures tax rates business/location wise.",
        inputs: ["Tax Name", "Percentage", "Type"],
        outputs: ["Tax ID"],
        tags: ["Rate Engine"]
    },
    master_disc: {
        stepId: "master_disc",
        stepName: "Discount Master",
        purpose: "Sets rules for SKU/Category/Value based discounts.",
        inputs: ["Rule Type", "Value", "Conditions"],
        outputs: ["Discount ID"],
        tags: ["Rules Engine"]
    },
    master_item: {
        stepId: "master_item",
        stepName: "Item Master",
        purpose: "Central definition of products.",
        inputs: ["Name", "SKU", "Barcode"],
        outputs: ["Item ID"],
        linkedMasters: ["Category Master", "Tax Master", "Discount Master"],
        tags: ["SKU", "Barcode", "Price"]
    },
    master_partner: {
        stepId: "master_partner",
        stepName: "Partner Master",
        purpose: "Manages Vendors and Customers.",
        inputs: ["Name", "Type (Vendor/Customer)", "GST/Tax ID"],
        outputs: ["Partner ID"],
        tags: ["CRM", "SRM"]
    },

    // --- INWARD FLOW (STOCK IN) ---
    in_select_vendor: {
        stepId: "in_select_vendor",
        stepName: "Select Vendor",
        purpose: "Identifies source of incoming stock.",
        inputs: ["Vendor Search"],
        outputs: ["Vendor ID"],
        linkedMasters: ["Partner Master"],
        connectedSteps: ["in_ref_no"]
    },
    in_ref_no: {
        stepId: "in_ref_no",
        stepName: "Source Document",
        purpose: "Captures source type (PO, Job Card, Invoice) & ID via scan/entry.",
        inputs: ["Doc Type", "Ref No / Barcode"],
        outputs: ["Unified Ref ID", "Doc Context"],
        coreRules: "Unique per Type+ID",
        connectedSteps: ["in_add_items"]
    },
    in_add_items: {
        stepId: "in_add_items",
        stepName: "Add Items",
        purpose: "Populate inventory list for inward.",
        inputs: ["SKU", "Barcode", "Qty", "Cost"],
        outputs: ["Line Items Array"],
        linkedMasters: ["Item Master"],
        tags: ["Scan", "Search"],
        connectedSteps: ["in_validate"]
    },
    in_validate: {
        stepId: "in_validate",
        stepName: "Set Selling Price",
        purpose: "Entry of MRP and Selling Price for the new stock.",
        inputs: ["Cost Price", "MRP", "Sale Price"],
        outputs: ["Priced Inventory List"],
        connectedSteps: ["in_ledger"]
    },
    in_ledger: {
        stepId: "in_ledger",
        stepName: "Ledger Entry (In)",
        purpose: "Records financial/inventory liability.",
        inputs: ["Validated List", "Ref No", "Vendor ID"],
        outputs: ["Ledger Transaction ID"],
        ledgerImpact: { type: "Movement In", account: "Inventory Asset", contra: "Accounts Payable" },
        tags: ["Single Source of Truth"],
        connectedSteps: ["in_stock"]
    },
    in_stock: {
        stepId: "in_stock",
        stepName: "Stock Update",
        purpose: "Increments physical quantity available.",
        inputs: ["SKU", "Qty", "Ref No"],
        outputs: ["New Stock Level"],
        stockImpact: { direction: "Increase", method: "Weighted Average/FIFO" },
        connectedSteps: []
    },

    // --- OUTWARD B2B FLOW ---
    b2b_select_customer: {
        stepId: "b2b_select_customer",
        stepName: "Select Customer",
        purpose: "Identifies B2B buyer.",
        inputs: ["Customer Search"],
        outputs: ["Customer ID"],
        linkedMasters: ["Partner Master"],
        connectedSteps: ["b2b_ref_no"]
    },
    b2b_ref_no: {
        stepId: "b2b_ref_no",
        stepName: "Gen Reference No",
        purpose: "Auto-generates Invoice/Order ID.",
        inputs: ["Sequence Config"],
        outputs: ["Ref No (e.g., INV-2024-999)"],
        connectedSteps: ["b2b_items"]
    },
    b2b_items: {
        stepId: "b2b_items",
        stepName: "Add Items (SKU)",
        purpose: "Select products for sale.",
        inputs: ["SKU Selection"],
        outputs: ["Cart Items"],
        linkedMasters: ["Item Master"],
        connectedSteps: ["b2b_ledger"]
    },
    b2b_ledger: {
        stepId: "b2b_ledger",
        stepName: "Ledger Entry (Out)",
        purpose: "Records sale and receivable.",
        inputs: ["Total Amount", "Ref No"],
        outputs: ["Ledger Transaction ID"],
        ledgerImpact: { type: "Movement Out", account: "Cost of Goods Sold", contra: "Accounts Receivable" },
        connectedSteps: ["b2b_stock"]
    },
    b2b_stock: {
        stepId: "b2b_stock",
        stepName: "Stock Update",
        purpose: "Decrements physical quantity.",
        inputs: ["SKU", "Qty", "Ref No"],
        outputs: ["New Stock Level"],
        stockImpact: { direction: "Decrease" },
        connectedSteps: []
    },

    // --- POS FLOW ---
    pos_scan: {
        stepId: "pos_scan",
        stepName: "Scan Barcode",
        purpose: "Rapid item entry for retail.",
        inputs: ["Barcode Scanner Stream"],
        outputs: ["Scanned Item"],
        linkedMasters: ["Item Master"],
        tags: ["High Speed"],
        connectedSteps: ["pos_cart"]
    },
    pos_cart: {
        stepId: "pos_cart",
        stepName: "POS Cart",
        purpose: "Holds active transaction items.",
        inputs: ["Scanned Items"],
        outputs: ["Cart State"],
        connectedSteps: ["pos_tax"]
    },
    pos_tax: {
        stepId: "pos_tax",
        stepName: "Tax Calculation",
        purpose: "Calculates applicable GST/VAT on the cart.",
        inputs: ["Cart State"],
        outputs: ["Tax Amount", "Gross Total"],
        linkedMasters: ["Tax Master"],
        connectedSteps: ["pos_disc"]
    },
    pos_disc: {
        stepId: "pos_disc",
        stepName: "Discount Calculation",
        purpose: "Applies discounts rules or coupons.",
        inputs: ["Gross Total", "Coupon/Rule"],
        outputs: ["Net Payable", "Discount Applied"],
        linkedMasters: ["Discount Master"],
        connectedSteps: ["pos_payment"]
    },
    pos_payment: {
        stepId: "pos_payment",
        stepName: "Payment",
        purpose: "Records payment against the pending transaction.",
        inputs: ["Cash/Card/UPI", "Gross Total"],
        outputs: ["Payment Status", "Receipt Metadata"],
        connectedSteps: ["pos_invoice"]
    },
    pos_invoice: {
        stepId: "pos_invoice",
        stepName: "Generate Invoice",
        purpose: "Creates a unique invoice reference number after payment.",
        inputs: ["Sequence Config", "Payment Success"],
        outputs: ["Invoice No", "Final Receipt"],
        coreRules: "Sequential, gap-less numbering",
        connectedSteps: ["pos_ledger"]
    },
    pos_ledger: {
        stepId: "pos_ledger",
        stepName: "Ledger Entry (Out)",
        purpose: "Records cash sale.",
        inputs: ["Payment Details", "Invoice No"],
        outputs: ["Ledger Transaction ID"],
        ledgerImpact: { type: "Movement Out", account: "Sales", contra: "Cash/Bank" },
        connectedSteps: ["pos_stock"]
    },
    pos_stock: {
        stepId: "pos_stock",
        stepName: "Stock Update",
        purpose: "Real-time stock deduction.",
        inputs: ["SKU", "Qty", "Invoice No"],
        outputs: ["New Stock Level"],
        stockImpact: { direction: "Decrease", urgent: true },
        connectedSteps: []
    }
};

// --- NODES DEFINITION ---
// Adjusted positions for overlap reduction and new POS steps
const NODES = [
    // LOGIN
    { id: 'client_login', x: 600, y: 50, label: 'Client Login', icon: LogIn, type: 'default', tags: ['Secure'] },
    { id: 'user_login', x: 600, y: 200, label: 'User Login', icon: Users, type: 'default', tags: ['Role Based'] },
    { id: 'dashboard', x: 600, y: 350, label: 'Dashboard', icon: LayoutDashboard, type: 'default', tags: ['Perms'] },

    // MASTERS (Left) - INCREASED VERTICAL SPACING (Gap ~250px)
    { id: 'master_dept', x: 250, y: 150, label: 'Dept Master', icon: Database, type: 'master', tags: ['Setup'] },
    { id: 'master_cat', x: 250, y: 400, label: 'Category Master', icon: Database, type: 'master', tags: ['Setup'] },
    { id: 'master_item', x: 250, y: 650, label: 'Item Master', icon: Box, type: 'master', tags: ['Core'] },

    { id: 'master_partner', x: -50, y: 150, label: 'Partner Master', icon: Users, type: 'master', tags: ['Config'] },
    { id: 'master_tax', x: -50, y: 400, label: 'Tax Master', icon: Percent, type: 'master', tags: ['Config'] },
    { id: 'master_disc', x: -50, y: 650, label: 'Discount Master', icon: Tags, type: 'master', tags: ['Config'] },

    // INWARD (Center)
    { id: 'in_select_vendor', x: 600, y: 550, label: 'Select Vendor', icon: Users, type: 'default', tags: ['Vendor'] },
    { id: 'in_ref_no', x: 600, y: 700, label: 'Source Doc (Ref)', icon: FileText, type: 'default', tags: ['PO/Job Card'] },
    { id: 'in_add_items', x: 600, y: 850, label: 'Add Items (SKU)', icon: Box, type: 'default', tags: ['Validation'] },
    { id: 'in_validate', x: 600, y: 1000, label: 'Set Selling Price', icon: Calculator, type: 'default', tags: ['Pricing'] },
    { id: 'in_ledger', x: 600, y: 1150, label: 'Ledger (In)', icon: TrendingDown, type: 'ledger', tags: ['Source of Truth'] },
    { id: 'in_stock', x: 600, y: 1300, label: 'Stock Update', icon: Database, type: 'stock', tags: ['Sync'] },

    // OUTWARD B2B (Right 1)
    { id: 'b2b_select_customer', x: 950, y: 550, label: 'Select Customer', icon: Users, type: 'default', tags: ['B2B'] },
    { id: 'b2b_ref_no', x: 950, y: 700, label: 'Gen Reference No', icon: FileText, type: 'default', tags: ['Auto'] },
    { id: 'b2b_items', x: 950, y: 850, label: 'Select Items', icon: Box, type: 'default', tags: ['Bulk'] },
    { id: 'b2b_ledger', x: 950, y: 1000, label: 'Ledger (Out)', icon: TrendingUp, type: 'ledger', tags: ['Audit'] },
    { id: 'b2b_stock', x: 950, y: 1150, label: 'Stock Update', icon: Database, type: 'stock', tags: ['Sync'] },

    // OUTWARD POS (Right 2) - UPDATED FLOW
    { id: 'pos_scan', x: 1300, y: 550, label: 'Scan Barcode', icon: ScanBarcode, type: 'default', tags: ['Fast'] },
    { id: 'pos_cart', x: 1300, y: 700, label: 'Live Cart', icon: ShoppingCart, type: 'default', tags: ['UI'] },
    // INSERTED
    { id: 'pos_tax', x: 1300, y: 850, label: 'Tax Calculation', icon: Calculator, type: 'default', tags: ['Auto'] },
    { id: 'pos_disc', x: 1300, y: 1000, label: 'Discount Calc', icon: Tags, type: 'default', tags: ['Offer'] },
    // REORDERED
    { id: 'pos_payment', x: 1300, y: 1150, label: 'Payment', icon: CreditCard, type: 'default', tags: ['$$$'] },
    { id: 'pos_invoice', x: 1300, y: 1300, label: 'Gen Invoice', icon: FileText, type: 'default', tags: ['REF'] },
    // 
    { id: 'pos_ledger', x: 1300, y: 1450, label: 'Ledger (Out)', icon: TrendingUp, type: 'ledger', tags: ['Audit'] },
    { id: 'pos_stock', x: 1300, y: 1600, label: 'Stock Update', icon: Database, type: 'stock', tags: ['Sync'] },
];

// --- EDGES DEFINITION ---
const EDGES = [
    // Auth
    { from: 'client_login', to: 'user_login' },
    { from: 'user_login', to: 'dashboard' },
    // Routing
    { from: 'dashboard', to: 'in_select_vendor', label: 'Inward' },
    { from: 'dashboard', to: 'b2b_select_customer', label: 'B2B Sales' },
    { from: 'dashboard', to: 'pos_scan', label: 'POS' },

    // Links to Masters
    { from: 'dashboard', to: 'master_dept', label: 'Setup' },
    { from: 'dashboard', to: 'master_cat' },
    { from: 'dashboard', to: 'master_item' },
    { from: 'dashboard', to: 'master_partner', label: 'Config' },
    { from: 'dashboard', to: 'master_tax' },
    { from: 'dashboard', to: 'master_disc' },

    // Master Refs (Dashed)
    { from: 'master_dept', to: 'master_cat', type: 'ref' },
    { from: 'master_cat', to: 'master_item', type: 'ref' },
    { from: 'master_tax', to: 'master_item', type: 'ref' },
    { from: 'master_disc', to: 'master_item', type: 'ref' },
    { from: 'master_item', to: 'in_add_items', type: 'ref' },
    { from: 'master_item', to: 'b2b_items', type: 'ref' },
    { from: 'master_item', to: 'pos_scan', type: 'ref' },
    // Link Tax master to POS Tax
    { from: 'master_tax', to: 'pos_tax', type: 'ref' },
    // Link Disc master to POS Disc 
    { from: 'master_disc', to: 'pos_disc', type: 'ref' },

    // Inward
    { from: 'in_select_vendor', to: 'in_ref_no' },
    { from: 'in_ref_no', to: 'in_add_items' },
    { from: 'in_add_items', to: 'in_validate' },
    { from: 'in_validate', to: 'in_ledger' },
    { from: 'in_ledger', to: 'in_stock' },

    // B2B
    { from: 'b2b_select_customer', to: 'b2b_ref_no' },
    { from: 'b2b_ref_no', to: 'b2b_items' },
    { from: 'b2b_items', to: 'b2b_ledger' },
    { from: 'b2b_ledger', to: 'b2b_stock' },

    // POS - UDPATED
    { from: 'pos_scan', to: 'pos_cart' },
    { from: 'pos_cart', to: 'pos_tax' }, // New
    { from: 'pos_tax', to: 'pos_disc' }, // New
    { from: 'pos_disc', to: 'pos_payment' }, // New
    { from: 'pos_payment', to: 'pos_invoice' },
    { from: 'pos_invoice', to: 'pos_ledger' },
    { from: 'pos_ledger', to: 'pos_stock' },
];

// --- COMPONENTS ---

const FlowNode = ({ node, onClick, isSelected }) => {
    const Icon = node.icon || Box;

    let styles = "bg-white border-slate-200 text-slate-500";
    let iconBg = "bg-slate-100 text-slate-600";

    if (node.type === 'master') {
        styles = "bg-purple-50 border-purple-200 text-purple-600";
        iconBg = "bg-white text-purple-600";
    } else if (node.type === 'ledger') {
        styles = "bg-blue-50 border-blue-200 text-blue-600";
        iconBg = "bg-white text-blue-600";
    } else if (node.type === 'stock') {
        styles = "bg-emerald-50 border-emerald-200 text-emerald-600";
        iconBg = "bg-white text-emerald-600";
    }

    if (isSelected) {
        styles += " ring-2 ring-blue-500 shadow-lg scale-105";
    }

    return (
        <div
            onClick={(e) => {
                e.stopPropagation();
                onClick(node);
            }}
            className={`absolute flex flex-col p-3 rounded-xl border-2 shadow-sm cursor-pointer transition-all duration-200 hover:shadow-md hover:scale-105 ${styles}`}
            style={{
                left: node.x,
                top: node.y,
                width: NODE_WIDTH,
                height: 'auto',
                minHeight: 80,
            }}
        >
            <div className="flex items-start gap-3">
                <div className={`p-2 rounded-lg shrink-0 ${iconBg}`}>
                    <Icon size={20} />
                </div>
                <div>
                    <div className="text-xs font-bold uppercase tracking-wider opacity-70 mb-1">
                        {node.type === 'default' ? 'Step' : node.type}
                    </div>
                    <div className="font-bold text-sm leading-tight text-slate-800">
                        {node.label}
                    </div>
                </div>
            </div>

            {node.tags && (
                <div className="mt-3 flex flex-wrap gap-1">
                    {node.tags.map(tag => (
                        <span key={tag} className="text-[10px] px-1.5 py-0.5 rounded bg-black/5 font-medium">
                            {tag}
                        </span>
                    ))}
                </div>
            )}

            {/* Handles (Visual only) */}
            <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-slate-400 rounded-full border-2 border-white"></div>
            <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-slate-400 rounded-full border-2 border-white"></div>
        </div>
    );
};

const FlowEdge = ({ fromNode, toNode, type, label }) => {
    const startX = fromNode.x + NODE_WIDTH / 2;
    const startY = fromNode.y + (fromNode.tags ? 110 : 80); // Approximate height adjust
    const endX = toNode.x + NODE_WIDTH / 2;
    const endY = toNode.y;

    // Curvature for smoother lines
    const controlY1 = startY + 50;
    const controlY2 = endY - 50;

    const pathD = `M ${startX} ${startY} C ${startX} ${controlY1}, ${endX} ${controlY2}, ${endX} ${endY}`;

    const isRef = type === 'ref';
    const color = isRef ? '#d8b4fe' : '#94a3b8';
    const dash = isRef ? '5,5' : 'none';
    const width = isRef ? 2 : 2;

    return (
        <g>
            <path
                d={pathD}
                stroke={color}
                strokeWidth={width}
                fill="none"
                strokeDasharray={dash}
                className={!isRef ? "animate-draw" : ""}
            />
            {!isRef && (
                <circle r="3" fill={color}>
                    <animateMotion dur="2s" repeatCount="indefinite" path={pathD} />
                </circle>
            )}
            {label && (
                <g transform={`translate(${(startX + endX) / 2}, ${(startY + endY) / 2})`}>
                    <rect x="-30" y="-10" width="60" height="20" rx="4" fill="white" stroke="#e2e8f0" />
                    <text x="0" y="4" textAnchor="middle" fontSize="10" fill="#64748b" fontWeight="600">{label}</text>
                </g>
            )}
        </g>
    );
};

export default function InventoryFlowchart() {
    const [scale, setScale] = useState(0.8);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const [startPan, setStartPan] = useState({ x: 0, y: 0 });
    const [selectedNode, setSelectedNode] = useState(null);
    const [sidebarOpen, setSidebarOpen] = useState(false);

    const containerRef = useRef(null);

    // Initialize view to center top
    useEffect(() => {
        setOffset({ x: 100, y: 50 });
    }, []);

    const handleMouseDown = (e) => {
        setIsDragging(true);
        setStartPan({ x: e.clientX - offset.x, y: e.clientY - offset.y });
    };

    const handleMouseMove = (e) => {
        if (!isDragging) return;
        setOffset({
            x: e.clientX - startPan.x,
            y: e.clientY - startPan.y
        });
    };

    const handleMouseUp = () => {
        setIsDragging(false);
    };

    const handleWheel = (e) => {
        if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const s = e.deltaY > 0 ? 0.9 : 1.1;
            setScale(prev => Math.min(Math.max(prev * s, 0.2), 2));
        }
    };

    const handleNodeClick = (node) => {
        const details = STEP_DETAILS[node.id];
        setSelectedNode(details || {
            stepId: node.id,
            stepName: node.label,
            purpose: "Standard Step",
            inputs: ["-"],
            outputs: ["-"]
        });
        setSidebarOpen(true);
    };

    return (
        <div className="flex h-screen w-full bg-slate-50 overflow-hidden relative">

            {/* CANVAS CONTAINER */}
            <div
                ref={containerRef}
                className="flex-grow h-full relative cursor-move"
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                onWheel={handleWheel}
            >
                <div
                    className="absolute origin-top-left transition-transform duration-75 ease-out"
                    style={{
                        transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                        width: CANVAS_WIDTH,
                        height: CANVAS_HEIGHT
                    }}
                >
                    {/* SVG LAYER FOR EDGES */}
                    <svg className="absolute top-0 left-0 w-full h-full pointer-events-none overflow-visible">
                        <defs>
                            <marker id="arrow" markerWidth="10" markerHeight="10" refX="10" refY="3" orient="auto" markerUnits="strokeWidth">
                                <path d="M0,0 L0,6 L9,3 z" fill="#94a3b8" />
                            </marker>
                        </defs>
                        {EDGES.map((edge, idx) => {
                            const from = NODES.find(n => n.id === edge.from);
                            const to = NODES.find(n => n.id === edge.to);
                            if (!from || !to) return null;
                            return <FlowEdge key={idx} fromNode={from} toNode={to} type={edge.type} label={edge.label} />;
                        })}
                    </svg>

                    {/* HTML LAYER FOR NODES */}
                    {NODES.map(node => (
                        <FlowNode
                            key={node.id}
                            node={node}
                            onClick={handleNodeClick}
                            isSelected={selectedNode?.stepId === node.id}
                        />
                    ))}
                </div>

                {/* UI CONTROLS */}
                <div className="absolute bottom-6 left-6 flex gap-2">
                    <div className="bg-white p-2 rounded-lg shadow-md border border-slate-200 flex gap-2">
                        <button onClick={() => setScale(s => s - 0.1)} className="p-2 hover:bg-slate-100 rounded text-slate-600"><ZoomOut size={20} /></button>
                        <span className="py-2 text-xs font-mono text-slate-400 w-12 text-center">{Math.round(scale * 100)}%</span>
                        <button onClick={() => setScale(s => s + 0.1)} className="p-2 hover:bg-slate-100 rounded text-slate-600"><ZoomIn size={20} /></button>
                    </div>
                    <div className="bg-white p-3 rounded-lg shadow-md border border-slate-200 text-xs text-slate-500 font-medium flex items-center gap-2">
                        <Move size={14} /> Drag to Pan
                    </div>
                </div>

                {/* LEGEND/HEADER */}
                <div className="absolute top-6 left-6 bg-white/95 backdrop-blur shadow-lg border border-slate-200 p-5 rounded-2xl max-w-sm pointer-events-none">
                    <div className="flex items-center gap-3 mb-2">
                        <div className="p-2 bg-blue-100 text-blue-600 rounded-lg">
                            <LayoutDashboard size={24} />
                        </div>
                        <div>
                            <h1 className="font-bold text-slate-900 text-lg leading-tight">Inventory Lifecycle</h1>
                            <p className="text-slate-500 text-xs">Interactive Flowchart</p>
                        </div>
                    </div>
                    <p className="text-sm text-slate-600 mb-3">
                        Visualize the complete flow from login to ledger. Click any step to view its detailed inputs, outputs, and logic.
                    </p>
                    <div className="flex gap-2 text-[10px] font-bold uppercase tracking-wider">
                        <span className="px-2 py-1 bg-purple-100 text-purple-700 rounded">Masters</span>
                        <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded">Ledger</span>
                        <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded">Stock</span>
                    </div>
                </div>
            </div>

            {/* SIDEBAR */}
            <div
                className={`absolute top-0 right-0 h-full w-96 bg-white shadow-2xl transform transition-transform duration-300 ease-in-out border-l border-slate-200 z-50 overflow-y-auto ${sidebarOpen ? 'translate-x-0' : 'translate-x-full'
                    }`}
            >
                <div className="p-6 pb-20">
                    <div className="flex justify-between items-center mb-6">
                        <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                            <Database size={18} className="text-blue-500" />
                            Step Metadata
                        </h2>
                        <button
                            onClick={() => setSidebarOpen(false)}
                            className="p-1 hover:bg-slate-100 rounded-full transition-colors text-slate-500"
                        >
                            <X size={24} />
                        </button>
                    </div>

                    {selectedNode && (
                        <div className="space-y-6">

                            {/* Header Card */}
                            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 relative overflow-hidden">
                                <div className="absolute top-0 right-0 p-4 opacity-10">
                                    <Database size={64} />
                                </div>
                                <div className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-1">ID: {selectedNode.stepId}</div>
                                <div className="text-xl font-bold text-slate-900">{selectedNode.stepName}</div>
                                <div className="text-sm text-slate-600 mt-2 italic">"{selectedNode.purpose}"</div>
                            </div>

                            {/* Data Blocks */}
                            <DataSection title="Inputs" data={selectedNode.inputs} icon={<ArrowRight size={14} />} />
                            <DataSection title="Outputs" data={selectedNode.outputs} icon={<ArrowRight size={14} />} />

                            {selectedNode.linkedMasters && selectedNode.linkedMasters.length > 0 && (
                                <div className="border border-purple-200 bg-purple-50 rounded-lg p-3">
                                    <h3 className="text-xs font-bold text-purple-700 uppercase mb-2">Linked Masters</h3>
                                    <div className="flex flex-wrap gap-2">
                                        {selectedNode.linkedMasters.map((m, i) => (
                                            <span key={i} className="text-xs font-medium px-2 py-1 bg-white border border-purple-200 rounded text-purple-600">{m}</span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Logic Impacts */}
                            {selectedNode.ledgerImpact && (
                                <div className="border border-blue-200 bg-blue-50 rounded-lg p-3">
                                    <h3 className="text-xs font-bold text-blue-700 uppercase mb-2 flex items-center gap-1">
                                        <TrendingUp size={12} /> Ledger Impact
                                    </h3>
                                    <div className="bg-white p-2 rounded border border-blue-100 text-blue-900 text-xs font-mono">
                                        <div className="grid grid-cols-[80px_1fr] gap-1">
                                            <span className="text-blue-400">Type:</span>
                                            <span>{selectedNode.ledgerImpact.type}</span>
                                            <span className="text-blue-400">Account:</span>
                                            <span>{selectedNode.ledgerImpact.account}</span>
                                            <span className="text-blue-400">Contra:</span>
                                            <span>{selectedNode.ledgerImpact.contra}</span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {selectedNode.stockImpact && (
                                <div className="border border-emerald-200 bg-emerald-50 rounded-lg p-3">
                                    <h3 className="text-xs font-bold text-emerald-700 uppercase mb-2 flex items-center gap-1">
                                        <Box size={12} /> Stock Impact
                                    </h3>
                                    <div className="bg-white p-2 rounded border border-emerald-100 text-emerald-900 text-xs font-mono">
                                        <div className="grid grid-cols-[80px_1fr] gap-1">
                                            <span className="text-emerald-400">Direction:</span>
                                            <span>{selectedNode.stockImpact.direction}</span>
                                            {selectedNode.stockImpact.method && (
                                                <>
                                                    <span className="text-emerald-400">Method:</span>
                                                    <span>{selectedNode.stockImpact.method}</span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Raw JSON View */}
                            <div className="pt-4 border-t border-slate-100">
                                <h3 className="text-xs font-bold text-slate-400 uppercase mb-2">Full Schema</h3>
                                <pre className="bg-slate-900 text-emerald-400 p-3 rounded-lg text-[10px] overflow-x-auto font-mono leading-relaxed shadow-inner">
                                    {JSON.stringify(selectedNode, null, 2)}
                                </pre>
                            </div>

                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

// Helper for Sidebar Sections
const DataSection = ({ title, data, icon }) => (
    <div>
        <h3 className="text-xs font-bold text-slate-500 uppercase mb-2 flex items-center gap-1">
            {icon} {title}
        </h3>
        <ul className="space-y-1">
            {Array.isArray(data) ? data.map((item, idx) => (
                <li key={idx} className="text-sm text-slate-700 pl-2 border-l-2 border-slate-300">
                    {item}
                </li>
            )) : (
                <li className="text-sm text-slate-700 pl-2 border-l-2 border-slate-300">{data}</li>
            )}
        </ul>
    </div>
);
