const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'chatgpt.db');
const db = new sqlite3.Database(dbPath);

// Kích hoạt ràng buộc khóa ngoại (foreign key) trong SQLite
db.serialize(() => {
    db.run("PRAGMA foreign_keys = ON;");
});

// Khởi tạo bảng nếu chưa tồn tại
function initDb() {
    return new Promise((resolve, reject) => {
        db.serialize(() => {
            db.run(`
                CREATE TABLE IF NOT EXISTS conversations (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
                )
            `, (err) => {
                if (err) return reject(err);
            });

            db.run(`
                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    conversation_id TEXT NOT NULL,
                    role TEXT NOT NULL,
                    content TEXT NOT NULL,
                    model TEXT,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
                )
            `, (err) => {
                if (err) return reject(err);
                resolve();
            });
        });
    });
}

// Lấy danh sách tất cả các cuộc hội thoại
function getConversations() {
    return new Promise((resolve, reject) => {
        db.all("SELECT * FROM conversations ORDER BY created_at DESC", [], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// Lấy toàn bộ tin nhắn của một cuộc hội thoại
function getMessages(conversationId) {
    return new Promise((resolve, reject) => {
        db.all("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC", [conversationId], (err, rows) => {
            if (err) reject(err);
            else resolve(rows);
        });
    });
}

// Tạo mới một cuộc hội thoại
function createConversation(id, title) {
    return new Promise((resolve, reject) => {
        db.run("INSERT INTO conversations (id, title) VALUES (?, ?)", [id, title], (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

// Thêm tin nhắn mới vào cuộc hội thoại
function addMessage(conversationId, role, content, model) {
    return new Promise((resolve, reject) => {
        db.run(
            "INSERT INTO messages (conversation_id, role, content, model) VALUES (?, ?, ?, ?)",
            [conversationId, role, content, model],
            function(err) {
                if (err) reject(err);
                else resolve(this.lastID);
            }
        );
    });
}

// Xóa cuộc hội thoại (tin nhắn liên quan sẽ tự động xóa nhờ CASCADE)
function deleteConversation(conversationId) {
    return new Promise((resolve, reject) => {
        db.run("DELETE FROM conversations WHERE id = ?", [conversationId], (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

// Đổi tên cuộc hội thoại
function renameConversation(conversationId, title) {
    return new Promise((resolve, reject) => {
        db.run("UPDATE conversations SET title = ? WHERE id = ?", [title, conversationId], (err) => {
            if (err) reject(err);
            else resolve();
        });
    });
}

module.exports = {
    initDb,
    getConversations,
    getMessages,
    createConversation,
    addMessage,
    deleteConversation,
    renameConversation
};
