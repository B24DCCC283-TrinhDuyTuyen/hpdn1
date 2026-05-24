// --- QUẢN LÝ TRẠNG THÁI ---
const API_BASE = window.location.port === '3000' ? '' : 'http://localhost:3000';
let conversations = [];
let currentConversationId = null;
let selectedModel = 'google/gemini-2.5-flash';
let isStreaming = false;
let renameTargetId = null;

// --- PHẦN TỬ DOM ---
const sidebar = document.getElementById('sidebar');
const menuBtn = document.getElementById('menuBtn');
const closeSidebarBtn = document.getElementById('closeSidebarBtn');
const newChatBtn = document.getElementById('newChatBtn');
const historyList = document.getElementById('historyList');
const modelSelect = document.getElementById('modelSelect');
const chatWindow = document.getElementById('chatWindow');
const welcomeContainer = document.getElementById('welcomeContainer');
const messagesList = document.getElementById('messagesList');
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');

// Modals
const renameModal = document.getElementById('renameModal');
const renameInput = document.getElementById('renameInput');
const cancelRenameBtn = document.getElementById('cancelRenameBtn');
const confirmRenameBtn = document.getElementById('confirmRenameBtn');

// Suggestions
const suggestionCards = document.querySelectorAll('.suggestion-card');

// --- HÀM KHỞI TẠO (INIT) ---
async function init() {
    // 1. Tải danh sách hội thoại từ SQLite
    await loadConversations();

    // 2. Thiết lập lắng nghe sự kiện (Event Listeners)
    setupEventListeners();

    // 3. Tự động chuyển đến cuộc hội thoại mới nhất nếu có, ngược lại hiển thị màn hình chào
    if (conversations.length > 0) {
        switchConversation(conversations[0].id);
    } else {
        showWelcomeScreen();
    }
}

// --- THIẾT LẬP SỰ KIỆN ---
function setupEventListeners() {
    // Sidebar responsive
    menuBtn.addEventListener('click', () => sidebar.classList.add('active'));
    closeSidebarBtn.addEventListener('click', () => sidebar.classList.remove('active'));

    // Nút Tạo chat mới
    newChatBtn.addEventListener('click', () => {
        createNewChatSession();
        sidebar.classList.remove('active');
    });

    // Ô nhập liệu tự giãn và nút gửi
    chatInput.addEventListener('input', () => {
        // Tự co giãn chiều cao
        chatInput.style.height = 'auto';
        chatInput.style.height = chatInput.scrollHeight + 'px';
        
        // Kích hoạt/Vô hiệu hóa nút gửi
        sendBtn.disabled = !chatInput.value.trim() || isStreaming;
    });

    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (!sendBtn.disabled) {
                handleSendMessage();
            }
        }
    });

    sendBtn.addEventListener('click', () => {
        if (!sendBtn.disabled) {
            handleSendMessage();
        }
    });

    // Thay đổi model AI
    modelSelect.addEventListener('change', (e) => {
        selectedModel = e.target.value;
    });

    // Nhấp vào thẻ gợi ý câu hỏi
    suggestionCards.forEach(card => {
        card.addEventListener('click', () => {
            const promptText = card.getAttribute('data-prompt');
            chatInput.value = promptText;
            chatInput.dispatchEvent(new Event('input'));
            handleSendMessage();
        });
    });

    // Modals đóng mở
    cancelRenameBtn.addEventListener('click', closeRenameModal);
    confirmRenameBtn.addEventListener('click', handleRenameConversation);
    renameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') handleRenameConversation();
    });
}

// --- XỬ LÝ API VÀ DỮ LIỆU ---

// Tải lịch sử hội thoại từ máy chủ
async function loadConversations() {
    try {
        const response = await fetch(`${API_BASE}/api/conversations`);
        if (!response.ok) throw new Error("Không thể tải danh sách trò chuyện");
        conversations = await response.json();
        renderConversations();
    } catch (err) {
        console.error("Lỗi loadConversations:", err);
        historyList.innerHTML = `<div style="color: var(--text-muted); font-size: 0.8rem; text-align: center; padding: 1rem;">Lỗi kết nối CSDL</div>`;
    }
}

// Hiển thị danh sách hội thoại ở Sidebar
function renderConversations() {
    if (conversations.length === 0) {
        historyList.innerHTML = `<div style="color: var(--text-muted); font-size: 0.8rem; text-align: center; padding: 1rem;">Chưa có cuộc trò chuyện nào</div>`;
        return;
    }

    historyList.innerHTML = '';
    conversations.forEach(chat => {
        const item = document.createElement('div');
        item.className = `chat-item ${chat.id === currentConversationId ? 'active' : ''}`;
        item.setAttribute('data-id', chat.id);

        item.innerHTML = `
            <div class="chat-item-content">
                <svg class="chat-item-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                </svg>
                <span class="chat-item-title">${escapeHtml(chat.title)}</span>
            </div>
            <div class="chat-item-actions">
                <button class="action-btn rename" title="Đổi tên">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <path d="M12 20h9"></path>
                        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                    </svg>
                </button>
                <button class="action-btn delete" title="Xóa">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                        <polyline points="3 6 5 6 21 6"></polyline>
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                    </svg>
                </button>
            </div>
        `;

        // Click để chuyển cuộc hội thoại
        item.querySelector('.chat-item-content').addEventListener('click', () => {
            if (isStreaming) return;
            switchConversation(chat.id);
            sidebar.classList.remove('active');
        });

        // Đổi tên
        item.querySelector('.rename').addEventListener('click', (e) => {
            e.stopPropagation();
            openRenameModal(chat.id, chat.title);
        });

        // Xóa
        item.querySelector('.delete').addEventListener('click', async (e) => {
            e.stopPropagation();
            if (isStreaming) return;
            if (confirm("Bạn có chắc chắn muốn xóa cuộc hội thoại này không?")) {
                await handleDeleteConversation(chat.id);
            }
        });

        historyList.appendChild(item);
    });
}

// Khởi tạo một phiên hội thoại trống mới
function createNewChatSession() {
    currentConversationId = null;
    document.querySelectorAll('.chat-item').forEach(el => el.classList.remove('active'));
    showWelcomeScreen();
    chatInput.value = '';
    chatInput.dispatchEvent(new Event('input'));
    chatInput.focus();
}

// Chuyển đổi cuộc hội thoại
async function switchConversation(id) {
    if (isStreaming) return;
    currentConversationId = id;
    
    // Cập nhật lớp active ở sidebar
    document.querySelectorAll('.chat-item').forEach(el => {
        el.classList.toggle('active', el.getAttribute('data-id') === id);
    });

    try {
        const response = await fetch(`${API_BASE}/api/conversations/${id}/messages`);
        if (!response.ok) throw new Error("Lỗi tải tin nhắn");
        const messages = await response.json();
        
        welcomeContainer.style.display = 'none';
        messagesList.style.display = 'flex';
        messagesList.innerHTML = '';
        
        messages.forEach(msg => {
            appendMessageMarkup(msg.role, msg.content, msg.model);
        });
        
        chatWindow.scrollTop = chatWindow.scrollHeight;
    } catch (err) {
        console.error("Lỗi chuyển hội thoại:", err);
    }
}

// Gửi tin nhắn và nhận stream
async function handleSendMessage() {
    const text = chatInput.value.trim();
    if (!text || isStreaming) return;

    isStreaming = true;
    chatInput.value = '';
    chatInput.style.height = 'auto';
    sendBtn.disabled = true;

    // Nếu chưa có hội thoại, tạo mới ID
    let isNewChat = false;
    if (!currentConversationId) {
        currentConversationId = generateUUID();
        isNewChat = true;
    }

    // Hiển thị phần chat
    welcomeContainer.style.display = 'none';
    messagesList.style.display = 'flex';

    // 1. Thêm tin nhắn của User vào giao diện
    appendMessageMarkup('user', text);
    chatWindow.scrollTop = chatWindow.scrollHeight;

    // 2. Tạo phần tử chứa tin nhắn của Assistant và hiển thị trạng thái chờ
    const assistantWrapper = document.createElement('div');
    assistantWrapper.className = 'message-wrapper assistant';
    
    const assistantMsg = document.createElement('div');
    assistantMsg.className = 'message';
    // Đặt vòng tròn spinner khi bắt đầu
    assistantMsg.innerHTML = '<span class="typing-cursor"></span>';
    
    const assistantMeta = document.createElement('div');
    assistantMeta.className = 'message-meta';
    assistantMeta.innerHTML = `
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:12px; height:12px;">
            <path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"/>
            <path d="M12 6v12M6 12h12"/>
        </svg>
        <span>${selectedModel}</span>
    `;

    assistantWrapper.appendChild(assistantMsg);
    assistantWrapper.appendChild(assistantMeta);
    messagesList.appendChild(assistantWrapper);
    chatWindow.scrollTop = chatWindow.scrollHeight;

    let assistantText = "";
    
    try {
        const response = await fetch(`${API_BASE}/api/chat`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                conversationId: currentConversationId,
                message: text,
                model: selectedModel
            })
        });

        if (!response.ok) {
            let errorMsg = "Gặp lỗi trong quá trình xử lý.";
            try {
                const errObj = await response.json();
                errorMsg = errObj.error || errorMsg;
            } catch (e) {
                try {
                    errorMsg = await response.text();
                } catch (textErr) {}
            }
            throw new Error(errorMsg);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop(); // giữ lại phần chưa tải hết

            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;

                if (trimmed.startsWith("data: ")) {
                    const dataStr = trimmed.slice(6).trim();
                    if (dataStr === "[DONE]") {
                        break;
                    }
                    try {
                        const parsed = JSON.parse(dataStr);
                        if (parsed.text) {
                            assistantText += parsed.text;
                            // Cập nhật Markdown của AI
                            assistantMsg.innerHTML = parseMarkdown(assistantText) + '<span class="typing-cursor"></span>';
                            chatWindow.scrollTop = chatWindow.scrollHeight;
                        } else if (parsed.error) {
                            throw new Error(parsed.error);
                        }
                    } catch (e) {
                        // Lỗi JSON không hoàn chỉnh, bỏ qua
                    }
                }
            }
        }

        // Xử lý nốt buffer còn lại nếu có
        if (buffer && buffer.startsWith("data: ")) {
            const dataStr = buffer.slice(6).trim();
            if (dataStr !== "[DONE]") {
                try {
                    const parsed = JSON.parse(dataStr);
                    if (parsed.text) {
                        assistantText += parsed.text;
                        assistantMsg.innerHTML = parseMarkdown(assistantText) + '<span class="typing-cursor"></span>';
                    }
                } catch (e) {}
            }
        }

    } catch (err) {
        console.error("Lỗi chat stream:", err);
        assistantMsg.innerHTML = `<div style="color: #ef4444; font-weight: 500;">Có lỗi xảy ra: ${err.message}</div>`;
    } finally {
        isStreaming = false;
        // Bỏ cursor gõ chữ
        const cursor = assistantMsg.querySelector('.typing-cursor');
        if (cursor) cursor.remove();
        
        // Tải lại hội thoại để cập nhật Sidebar (ví dụ tên cuộc trò chuyện tự sinh)
        await loadConversations();
        
        // Nếu là chat mới thì chọn đúng chat mới
        if (isNewChat) {
            // Thiết lập active class đúng chỗ
            currentConversationId = currentConversationId; 
            document.querySelectorAll('.chat-item').forEach(el => {
                el.classList.toggle('active', el.getAttribute('data-id') === currentConversationId);
            });
        }
        
        chatInput.dispatchEvent(new Event('input'));
        chatInput.focus();
    }
}

// Xóa cuộc hội thoại
async function handleDeleteConversation(id) {
    try {
        const response = await fetch(`${API_BASE}/api/conversations/${id}`, { method: 'DELETE' });
        if (!response.ok) throw new Error("Lỗi không xóa được hội thoại");
        
        await loadConversations();
        
        if (currentConversationId === id) {
            if (conversations.length > 0) {
                switchConversation(conversations[0].id);
            } else {
                createNewChatSession();
            }
        }
    } catch (err) {
        console.error("Lỗi xóa hội thoại:", err);
    }
}

// --- XỬ LÝ MODAL RENAME ---

function openRenameModal(id, currentTitle) {
    renameTargetId = id;
    renameInput.value = currentTitle;
    renameModal.classList.add('active');
    renameInput.focus();
    renameInput.select();
}

function closeRenameModal() {
    renameModal.classList.remove('active');
    renameTargetId = null;
}

async function handleRenameConversation() {
    const newTitle = renameInput.value.trim();
    if (!newTitle || !renameTargetId) return;

    try {
        const response = await fetch(`${API_BASE}/api/conversations/${renameTargetId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: newTitle })
        });
        if (!response.ok) throw new Error("Lỗi đổi tên");
        
        closeRenameModal();
        await loadConversations();
        
        // Giữ active ở sidebar
        if (currentConversationId) {
            document.querySelectorAll('.chat-item').forEach(el => {
                el.classList.toggle('active', el.getAttribute('data-id') === currentConversationId);
            });
        }
    } catch (err) {
        console.error("Lỗi đổi tên:", err);
    }
}

// --- Giao diện bổ trợ ---

function showWelcomeScreen() {
    welcomeContainer.style.display = 'flex';
    messagesList.style.display = 'none';
    messagesList.innerHTML = '';
}

// Vẽ Markup tin nhắn và thêm vào Messages List
function appendMessageMarkup(role, content, modelName = null) {
    const wrapper = document.createElement('div');
    wrapper.className = `message-wrapper ${role}`;

    const msg = document.createElement('div');
    msg.className = 'message';
    msg.innerHTML = parseMarkdown(content);

    const meta = document.createElement('div');
    meta.className = 'message-meta';
    
    if (role === 'user') {
        meta.innerHTML = '<span>Bạn</span>';
    } else {
        const displayModel = modelName || selectedModel;
        meta.innerHTML = `
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="width:12px; height:12px;">
                <path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"/>
                <path d="M12 6v12M6 12h12"/>
            </svg>
            <span>${displayModel}</span>
        `;
    }

    wrapper.appendChild(msg);
    wrapper.appendChild(meta);
    messagesList.appendChild(wrapper);
}

// --- BỘ PHÂN TÍCH MARKDOWN TỰ VIẾT (MARKDOWN PARSER) ---

function parseMarkdown(text) {
    if (!text) return "";

    // 1. Tránh XSS bằng cách mã hóa HTML
    let escaped = text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");

    const codeBlocksTemp = {};
    let blockIdCounter = 0;

    // 2. Trích xuất code blocks (```ngon_ngu\ncode```)
    const codeBlockRegex = /```(\w*)\n([\s\S]*?)```/g;
    let html = escaped.replace(codeBlockRegex, (match, lang, code) => {
        const language = lang || "code";
        const id = `CODEBLOCK_${Date.now()}_${blockIdCounter++}`;
        codeBlocksTemp[id] = { language, code: code.trim() };
        return `##${id}##`;
    });

    // 3. Phân tích inline code: `code`
    html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>');

    // 4. Phân tích bold: **chữ đậm**
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

    // 5. Phân tích italic: *chữ nghiêng*
    html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

    // 6. Phân tích list: dấu gạch đầu dòng "-"
    html = html.replace(/^\s*[-*]\s+(.+)$/gm, '<li>$1</li>');
    
    // Gộp các thẻ <li> cạnh nhau vào <ul>
    html = html.replace(/(<li>[\s\S]*?<\/li>)/g, '<ul>$1</ul>');
    html = html.replace(/<\/ul>\s*<ul>/g, '');

    // 7. Đút lại code blocks với giao diện Premium, có nút Copy
    Object.keys(codeBlocksTemp).forEach(id => {
        const block = codeBlocksTemp[id];
        const wrapper = `
            <div class="code-block-wrapper">
                <div class="code-header">
                    <span class="code-lang">${block.language}</span>
                    <button class="copy-btn" onclick="copyCode(this)">
                        <svg class="copy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                            <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                        </svg>
                        Sao chép
                    </button>
                </div>
                <pre><code>${block.code}</code></pre>
            </div>
        `;
        html = html.replace(`##${id}##`, wrapper);
    });

    // 8. Tách các đoạn văn bằng dòng trống kép (\n\n)
    const segments = html.split(/\n\n+/);
    return segments.map(seg => {
        const trimmed = seg.trim();
        if (!trimmed) return "";
        // Nếu đoạn chứa code block wrapper hoặc <ul> thì không cần bọc thẻ <p>
        if (trimmed.startsWith('<div class="code-block-wrapper"') || trimmed.startsWith('<ul>')) {
            return trimmed;
        }
        return `<p>${trimmed.replace(/\n/g, "<br>")}</p>`;
    }).join("");
}

// Đưa hàm copy code ra biến toàn cục (Global) để gọi từ sự kiện onclick trong HTML
window.copyCode = function(button) {
    const pre = button.closest('.code-block-wrapper').querySelector('pre');
    const code = pre.textContent;
    navigator.clipboard.writeText(code).then(() => {
        const originalText = button.innerHTML;
        button.innerHTML = `
            <svg class="copy-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--accent-color);">
                <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            <span style="color: var(--accent-color); font-weight:600;">Đã sao chép!</span>
        `;
        setTimeout(() => {
            button.innerHTML = originalText;
        }, 2000);
    }).catch(err => {
        console.error("Lỗi copy code:", err);
    });
};

// --- HÀM TẠO UUID TIỆN ÍCH ---
function generateUUID() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

// Tránh tiêm nhiễm mã XSS
function escapeHtml(text) {
    if (!text) return "";
    return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Khởi chạy ứng dụng
document.addEventListener('DOMContentLoaded', init);
