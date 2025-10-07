// API Configuration
const API_KEY = localStorage.getItem('apiKey') || 'your-api-key-change-this';
const API_BASE = window.location.origin;

// Auth headers
function getHeaders() {
    return {
        'Content-Type': 'application/json',
        'X-API-Key': API_KEY,
        'Authorization': `Bearer ${localStorage.getItem('authToken')}`
    };
}

// Check authentication on page load
if (!localStorage.getItem('authToken') && !window.location.pathname.includes('login')) {
    window.location.href = '/login';
}

// Global state
let currentTab = 'dashboard';
let allTransactions = [];
let allUsers = [];
let updateIntervals = [];

// =========================
// Utility Functions
// =========================
function formatTimestamp(timestamp) {
    const date = new Date(timestamp * 1000);
    return date.toLocaleString();
}

function formatTime(timestamp) {
    const date = new Date(timestamp * 1000);
    return date.toLocaleTimeString();
}

function showNotification(message, type = 'info') {
    // Simple notification - can be enhanced
    alert(message);
}

function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// =========================
// API Functions
// =========================
async function apiCall(endpoint, options = {}) {
    try {
        const response = await fetch(`${API_BASE}${endpoint}`, {
            ...options,
            headers: getHeaders()
        });

        if (response.status === 401) {
            localStorage.removeItem('authToken');
            window.location.href = '/login';
            return null;
        }

        const data = await response.json();
        return { ok: response.ok, status: response.status, data };
    } catch (error) {
        console.error('API Error:', error);
        return { ok: false, error: error.message };
    }
}

// =========================
// Dashboard Functions
// =========================
async function loadSystemStatus() {
    const result = await apiCall('/status');
    if (!result || !result.ok) return;

    const { components, storage } = result.data;

    // Update status badges
    document.getElementById('internetStatus').textContent = components.internet ? 'Connected' : 'Offline';
    document.getElementById('internetStatus').style.color = components.internet ? 'var(--success)' : 'var(--danger)';

    document.getElementById('firebaseStatus').textContent = components.firebase ? 'Connected' : 'Offline';
    document.getElementById('firebaseStatus').style.color = components.firebase ? 'var(--success)' : 'var(--warning)';

    document.getElementById('rfidStatus').textContent = components.rfid_readers ? 'Online' : 'Offline';
    document.getElementById('rfidStatus').style.color = components.rfid_readers ? 'var(--success)' : 'var(--danger)';

    document.getElementById('storageStatus').textContent = `${storage.tx_dir_gb} / ${storage.cap_gb} GB`;
    document.getElementById('storageStatus').style.color = 
        storage.tx_dir_gb > storage.cap_gb * 0.8 ? 'var(--warning)' : 'var(--success)';
}

async function loadTodayStats() {
    const result = await apiCall('/get_today_stats');
    if (!result || !result.ok) return;

    const stats = result.data;
    document.getElementById('totalScans').textContent = stats.total || 0;
    document.getElementById('grantedScans').textContent = stats.granted || 0;
    document.getElementById('deniedScans').textContent = stats.denied || 0;
    document.getElementById('blockedScans').textContent = stats.blocked || 0;
}

async function loadLiveTransactions() {
    const result = await apiCall('/get_transactions?limit=10');
    if (!result || !result.ok) return;

    const transactions = result.data;
    const tbody = document.getElementById('liveTransactions');

    if (transactions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center">No transactions yet</td></tr>';
        return;
    }

    tbody.innerHTML = transactions.map(tx => {
        const statusClass = tx.status === 'Access Granted' ? 'status-granted' :
                          tx.status === 'Blocked' ? 'status-blocked' : 'status-denied';
        return `
            <tr>
                <td>${formatTime(tx.timestamp)}</td>
                <td>${tx.name}</td>
                <td>${tx.card}</td>
                <td>Reader ${tx.reader}</td>
                <td><span class="status-badge-table ${statusClass}">${tx.status}</span></td>
            </tr>
        `;
    }).join('');
}

function initDashboard() {
    loadSystemStatus();
    loadTodayStats();
    loadLiveTransactions();

    // Auto-refresh every 5 seconds
    updateIntervals.push(setInterval(loadLiveTransactions, 5000));
    updateIntervals.push(setInterval(loadTodayStats, 10000));
    updateIntervals.push(setInterval(loadSystemStatus, 30000));
}

// =========================
// Transactions Functions
// =========================
async function loadAllTransactions(limit = 50) {
    const result = await apiCall(`/get_transactions?limit=${limit}`);
    if (!result || !result.ok) return;

    allTransactions = result.data;
    renderTransactions(allTransactions);
}

function renderTransactions(transactions) {
    const tbody = document.getElementById('transactionsTable');

    if (transactions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center">No transactions found</td></tr>';
        return;
    }

    tbody.innerHTML = transactions.map(tx => {
        const statusClass = tx.status === 'Access Granted' ? 'status-granted' :
                          tx.status === 'Blocked' ? 'status-blocked' : 'status-denied';
        return `
            <tr>
                <td>${formatTimestamp(tx.timestamp)}</td>
                <td>${tx.name}</td>
                <td>${tx.card}</td>
                <td>Reader ${tx.reader}</td>
                <td><span class="status-badge-table ${statusClass}">${tx.status}</span></td>
            </tr>
        `;
    }).join('');
}

function filterTransactions(searchTerm) {
    const filtered = allTransactions.filter(tx => 
        tx.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        tx.card.includes(searchTerm)
    );
    renderTransactions(filtered);
}

function initTransactions() {
    loadAllTransactions();

    document.getElementById('txLimit').addEventListener('change', (e) => {
        loadAllTransactions(e.target.value);
    });

    document.getElementById('txSearch').addEventListener('input', 
        debounce((e) => filterTransactions(e.target.value), 300)
    );

    document.getElementById('downloadCsvBtn').addEventListener('click', downloadCsv);
}

async function downloadCsv() {
    const result = await apiCall('/download_transactions_csv');
    if (!result || !result.ok) {
        showNotification('Failed to generate CSV', 'error');
        return;
    }

    // Create blob and download
    const csvContent = result.data.csv;
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `transactions_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
}

// =========================
// Users Functions
// =========================
async function loadUsers() {
    const result = await apiCall('/get_users');
    if (!result || !result.ok) return;

    allUsers = result.data;
    renderUsers(allUsers);
}

function renderUsers(users) {
    const tbody = document.getElementById('usersTable');

    if (users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center">No users found</td></tr>';
        return;
    }

    tbody.innerHTML = users.map(user => {
        const statusBadge = user.blocked ? 
            '<span class="badge-blocked">BLOCKED</span>' : 
            '<span class="badge-active">ACTIVE</span>';
        
        const blockBtn = user.blocked ?
            `<button class="action-btn btn-success" onclick="unblockUser('${user.card_number}')">Unblock</button>` :
            `<button class="action-btn btn-warning" onclick="blockUser('${user.card_number}')">Block</button>`;

        return `
            <tr>
                <td>${user.name}</td>
                <td>${user.card_number}</td>
                <td>${user.id}</td>
                <td>${statusBadge}</td>
                <td>
                    ${blockBtn}
                    <button class="action-btn btn-danger" onclick="deleteUser('${user.card_number}', '${user.name}')">Delete</button>
                </td>
            </tr>
        `;
    }).join('');
}

function filterUsers(searchTerm) {
    const filtered = allUsers.filter(user => 
        user.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.card_number.includes(searchTerm) ||
        user.id.toLowerCase().includes(searchTerm.toLowerCase())
    );
    renderUsers(filtered);
}

function initUsers() {
    loadUsers();

    document.getElementById('userSearch').addEventListener('input',
        debounce((e) => filterUsers(e.target.value), 300)
    );

    document.getElementById('addUserBtn').addEventListener('click', () => {
        document.getElementById('addUserModal').classList.add('show');
    });

    document.getElementById('addUserForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        await addUser();
    });
}

async function addUser() {
    const userData = {
        name: document.getElementById('newUserName').value,
        card_number: document.getElementById('newUserCard').value,
        id: document.getElementById('newUserId').value,
        ref_id: document.getElementById('newUserRefId').value || ''
    };

    const result = await apiCall('/add_user', {
        method: 'POST',
        body: JSON.stringify(userData)
    });

    if (result && result.ok) {
        showNotification('User added successfully', 'success');
        closeModal();
        document.getElementById('addUserForm').reset();
        loadUsers();
    } else {
        showNotification(result?.data?.message || 'Failed to add user', 'error');
    }
}

async function blockUser(cardNumber) {
    if (!confirm('Are you sure you want to block this user?')) return;

    const result = await apiCall('/block_user', {
        method: 'POST',
        body: JSON.stringify({ card_number: cardNumber })
    });

    if (result && result.ok) {
        showNotification('User blocked successfully', 'success');
        loadUsers();
    } else {
        showNotification('Failed to block user', 'error');
    }
}

async function unblockUser(cardNumber) {
    const result = await apiCall('/unblock_user', {
        method: 'POST',
        body: JSON.stringify({ card_number: cardNumber })
    });

    if (result && result.ok) {
        showNotification('User unblocked successfully', 'success');
        loadUsers();
    } else {
        showNotification('Failed to unblock user', 'error');
    }
}

async function deleteUser(cardNumber, name) {
    if (!confirm(`Are you sure you want to delete user "${name}"?`)) return;

    const result = await apiCall('/delete_user', {
        method: 'POST',
        body: JSON.stringify({ card_number: cardNumber })
    });

    if (result && result.ok) {
        showNotification('User deleted successfully', 'success');
        loadUsers();
    } else {
        showNotification('Failed to delete user', 'error');
    }
}

// =========================
// Analytics Functions
// =========================
function initAnalytics() {
    document.getElementById('analyticsSearchBtn').addEventListener('click', searchUserAnalytics);
    document.getElementById('analyticsSearch').addEventListener('keypress', (e) => {
        if (e.key === 'Enter') searchUserAnalytics();
    });
}

async function searchUserAnalytics() {
    const searchTerm = document.getElementById('analyticsSearch').value.trim();
    if (!searchTerm) return;

    // Load all users and transactions
    const usersResult = await apiCall('/get_users');
    const txResult = await apiCall('/get_transactions?limit=500');

    if (!usersResult?.ok || !txResult?.ok) {
        showNotification('Failed to load data', 'error');
        return;
    }

    const users = usersResult.data;
    const transactions = txResult.data;

    // Find user
    const user = users.find(u => 
        u.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        u.card_number === searchTerm
    );

    if (!user) {
        showNotification('User not found', 'error');
        return;
    }

    // Filter transactions for this user
    const userTransactions = transactions.filter(tx => tx.card === user.card_number);

    // Display results
    document.getElementById('analyticsEmpty').style.display = 'none';
    document.getElementById('analyticsResults').style.display = 'block';

    // User info
    const statusBadge = user.blocked ? 
        '<span class="badge-blocked">BLOCKED</span>' : 
        '<span class="badge-active">ACTIVE</span>';

    document.getElementById('userInfo').innerHTML = `
        <div class="user-info-grid">
            <div class="user-info-item">
                <label>Name</label>
                <div class="value">${user.name}</div>
            </div>
            <div class="user-info-item">
                <label>Card Number</label>
                <div class="value">${user.card_number}</div>
            </div>
            <div class="user-info-item">
                <label>User ID</label>
                <div class="value">${user.id}</div>
            </div>
            <div class="user-info-item">
                <label>Status</label>
                <div class="value">${statusBadge}</div>
            </div>
        </div>
    `;

    // User activity
    const tbody = document.getElementById('userActivityTable');
    if (userTransactions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" class="text-center">No activity found</td></tr>';
    } else {
        tbody.innerHTML = userTransactions.slice(0, 50).map(tx => {
            const statusClass = tx.status === 'Access Granted' ? 'status-granted' :
                              tx.status === 'Blocked' ? 'status-blocked' : 'status-denied';
            return `
                <tr>
                    <td>${formatTimestamp(tx.timestamp)}</td>
                    <td>Reader ${tx.reader}</td>
                    <td><span class="status-badge-table ${statusClass}">${tx.status}</span></td>
                </tr>
            `;
        }).join('');
    }
}

// =========================
// Relay Control
// =========================
async function controlRelay(relayNum, action) {
    const result = await apiCall('/relay', {
        method: 'POST',
        body: JSON.stringify({
            relay: relayNum,
            action: action
        })
    });

    if (result && result.ok) {
        showNotification(`Relay ${relayNum}: ${action}`, 'success');
    } else {
        showNotification('Relay control failed', 'error');
    }
}

// =========================
// Configuration Management
// =========================
let currentConfig = null;

async function loadConfiguration() {
    const result = await apiCall('/get_config');
    if (!result || !result.ok) {
        showNotification('Failed to load configuration', 'error');
        return;
    }

    currentConfig = result.data.config;
    displayConfiguration(currentConfig);
}

function displayConfiguration(config) {
    // Set reader bit selections
    document.getElementById('reader1Bits').value = config.wiegand_bits.reader_1;
    document.getElementById('reader2Bits').value = config.wiegand_bits.reader_2;
    document.getElementById('reader3Bits').value = config.wiegand_bits.reader_3;

    // Display current values
    document.querySelector('#reader1Status .current-bits').textContent = config.wiegand_bits.reader_1;
    document.querySelector('#reader2Status .current-bits').textContent = config.wiegand_bits.reader_2;
    document.querySelector('#reader3Status .current-bits').textContent = config.wiegand_bits.reader_3;

    // Duplicate prevention & tracking
    document.getElementById('scanDelay').value = config.scan_delay_seconds;
    document.getElementById('entryExitEnabled').checked = config.entry_exit_tracking.enabled;
    document.getElementById('entryExitGap').value = config.entry_exit_tracking.min_gap_seconds;
    
    // Show/hide entry/exit gap setting based on enabled state
    const gapGroup = document.getElementById('entryExitGapGroup');
    if (config.entry_exit_tracking.enabled) {
        gapGroup.style.display = 'block';
    } else {
        gapGroup.style.display = 'none';
    }
    
    // Entity configuration
    document.getElementById('entityId').value = config.entity_id || 'default_entity';
    
    // Advanced RFID settings
    document.getElementById('wiegandTimeout').value = config.wiegand_timeout_ms;
}

function initConfiguration() {
    loadConfiguration();

    document.getElementById('configForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        await saveConfiguration();
    });

    document.getElementById('resetConfigBtn').addEventListener('click', () => {
        if (currentConfig) {
            displayConfiguration(currentConfig);
        }
    });
    
    // Entry/Exit toggle handler
    document.getElementById('entryExitEnabled').addEventListener('change', (e) => {
        const gapGroup = document.getElementById('entryExitGapGroup');
        if (e.target.checked) {
            gapGroup.style.display = 'block';
        } else {
            gapGroup.style.display = 'none';
        }
    });
    
    // Security form handler
    document.getElementById('securityForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        await updateSecuritySettings();
    });
}

async function saveConfiguration() {
    const newConfig = {
        wiegand_bits: {
            reader_1: parseInt(document.getElementById('reader1Bits').value),
            reader_2: parseInt(document.getElementById('reader2Bits').value),
            reader_3: parseInt(document.getElementById('reader3Bits').value)
        },
        wiegand_timeout_ms: parseInt(document.getElementById('wiegandTimeout').value),
        scan_delay_seconds: parseInt(document.getElementById('scanDelay').value),
        entry_exit_tracking: {
            enabled: document.getElementById('entryExitEnabled').checked,
            min_gap_seconds: parseInt(document.getElementById('entryExitGap').value)
        },
        entity_id: document.getElementById('entityId').value.trim() || 'default_entity'
    };

    const saveBtn = document.getElementById('saveConfigBtn');
    const originalText = saveBtn.innerHTML;
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span>Saving...</span>';

    const result = await apiCall('/update_config', {
        method: 'POST',
        body: JSON.stringify({ config: newConfig })
    });

    saveBtn.disabled = false;
    saveBtn.innerHTML = originalText;

    if (result && result.ok) {
        showNotification(result.data.message || 'Configuration saved successfully', 'success');
        currentConfig = newConfig;
        displayConfiguration(newConfig);
    } else {
        showNotification(result?.data?.message || 'Failed to save configuration', 'error');
    }
}

async function updateSecuritySettings() {
    const newPassword = document.getElementById('newPassword').value;
    const confirmPassword = document.getElementById('confirmPassword').value;
    const newApiKey = document.getElementById('newApiKey').value;
    
    // Validate passwords match if provided
    if (newPassword && newPassword !== confirmPassword) {
        showNotification('Passwords do not match', 'error');
        return;
    }
    
    // Check if at least one field is provided
    if (!newPassword && !newApiKey) {
        showNotification('Please enter a new password or API key', 'error');
        return;
    }
    
    // Confirm security change
    if (!confirm('Are you sure you want to update security settings? You will need to update your saved credentials.')) {
        return;
    }
    
    const updateBtn = document.getElementById('updateSecurityBtn');
    const originalText = updateBtn.innerHTML;
    updateBtn.disabled = true;
    updateBtn.innerHTML = '<span>Updating...</span>';
    
    const data = {};
    if (newPassword) data.new_password = newPassword;
    if (newApiKey) data.new_api_key = newApiKey;
    
    const result = await apiCall('/update_security', {
        method: 'POST',
        body: JSON.stringify(data)
    });
    
    updateBtn.disabled = false;
    updateBtn.innerHTML = originalText;
    
    if (result && result.ok) {
        showNotification(result.data.message || 'Security settings updated!', 'success');
        
        // Clear form
        document.getElementById('newPassword').value = '';
        document.getElementById('confirmPassword').value = '';
        document.getElementById('newApiKey').value = '';
        
        // If API key changed, show reminder
        if (newApiKey) {
            setTimeout(() => {
                alert('IMPORTANT: Update your API key in localStorage!\n\n1. Press F12\n2. Console tab\n3. Run: setApiKey(\'' + newApiKey + '\')');
            }, 500);
        }
    } else {
        showNotification(result?.data?.message || 'Failed to update security settings', 'error');
    }
}

// Make it global for onclick handlers
window.controlRelay = controlRelay;
window.blockUser = blockUser;
window.unblockUser = unblockUser;
window.deleteUser = deleteUser;

// =========================
// Tab Navigation
// =========================
function switchTab(tabName) {
    // Clear intervals
    updateIntervals.forEach(interval => clearInterval(interval));
    updateIntervals = [];

    // Hide all tabs
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });

    // Remove active from nav items
    document.querySelectorAll('.nav-item').forEach(item => {
        item.classList.remove('active');
    });

    // Show selected tab
    document.getElementById(`${tabName}Tab`).classList.add('active');
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');

    currentTab = tabName;

    // Initialize tab content
    switch(tabName) {
        case 'dashboard':
            initDashboard();
            break;
        case 'transactions':
            initTransactions();
            break;
        case 'users':
            initUsers();
            break;
        case 'analytics':
            initAnalytics();
            break;
        case 'config':
            initConfiguration();
            break;
    }
}

// =========================
// Modal Functions
// =========================
function closeModal() {
    document.getElementById('addUserModal').classList.remove('show');
}

window.closeModal = closeModal;

// =========================
// Logout
// =========================
async function logout() {
    await apiCall('/logout', { method: 'POST' });
    localStorage.removeItem('authToken');
    localStorage.removeItem('username');
    window.location.href = '/login';
}

// =========================
// Initialization
// =========================
document.addEventListener('DOMContentLoaded', () => {
    // Set username display
    const username = localStorage.getItem('username') || 'Admin';
    const userDisplay = document.getElementById('userDisplay');
    if (userDisplay) {
        userDisplay.textContent = `Logged in as ${username}`;
    }

    // Tab navigation
    document.querySelectorAll('.nav-item').forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const tab = item.getAttribute('data-tab');
            switchTab(tab);
        });
    });

    // Logout button
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', logout);
    }

    // Close modal on outside click
    document.getElementById('addUserModal').addEventListener('click', (e) => {
        if (e.target.id === 'addUserModal') {
            closeModal();
        }
    });

    // Initialize first tab
    switchTab('dashboard');
});

// Handle page visibility for auto-refresh
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        // Clear intervals when page is hidden
        updateIntervals.forEach(interval => clearInterval(interval));
        updateIntervals = [];
    } else {
        // Restart intervals when page is visible
        if (currentTab === 'dashboard') {
            initDashboard();
        }
    }
});

