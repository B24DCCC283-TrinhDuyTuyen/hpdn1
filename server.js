require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Khởi tạo cơ sở dữ liệu khi chạy server
db.initDb()
    .then(() => console.log('SQLite Database đã được khởi tạo thành công.'))
    .catch((err) => console.error('Lỗi khởi tạo cơ sở dữ liệu:', err));

// --- CÁC ROUTE API ---

// Lấy danh sách hội thoại
app.get('/api/conversations', async (req, res) => {
    try {
        const list = await db.getConversations();
        res.json(list);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Lấy danh sách tin nhắn của một hội thoại
app.get('/api/conversations/:id/messages', async (req, res) => {
    try {
        const messages = await db.getMessages(req.params.id);
        res.json(messages);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Tạo một cuộc hội thoại mới
app.post('/api/conversations', async (req, res) => {
    const { id, title } = req.body;
    if (!id) {
        return res.status(400).json({ error: "Yêu cầu ID cuộc trò chuyện" });
    }
    try {
        await db.createConversation(id, title || "Cuộc trò chuyện mới");
        res.status(201).json({ id, title: title || "Cuộc trò chuyện mới" });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Xóa cuộc hội thoại
app.delete('/api/conversations/:id', async (req, res) => {
    try {
        await db.deleteConversation(req.params.id);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Đổi tên cuộc hội thoại
app.patch('/api/conversations/:id', async (req, res) => {
    const { title } = req.body;
    if (!title) {
        return res.status(400).json({ error: "Yêu cầu tiêu đề mới" });
    }
    try {
        await db.renameConversation(req.params.id, title);
        res.json({ success: true, title });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// Endpoint chat truyền phát (stream) dữ liệu
app.post('/api/chat', async (req, res) => {
    const { conversationId, message, model } = req.body;
    if (!conversationId || !message) {
        return res.status(400).json({ error: "Yêu cầu conversationId và message" });
    }

    try {
        // Kiểm tra hội thoại đã tồn tại trong DB chưa, nếu chưa thì tạo mới tự động
        const conversations = await db.getConversations();
        const conversationExists = conversations.some(c => c.id === conversationId);
        if (!conversationExists) {
            const title = message.substring(0, 30) + (message.length > 30 ? "..." : "");
            await db.createConversation(conversationId, title);
        }

        // Lấy lịch sử chat để gửi kèm trong Prompt (giúp AI nhớ ngữ cảnh)
        const history = await db.getMessages(conversationId);
        const messagesContext = history.map(msg => ({
            role: msg.role,
            content: msg.content
        }));

        // Thêm tin nhắn hiện tại của user vào ngữ cảnh
        messagesContext.push({
            role: 'user',
            content: message
        });

        // Lưu tin nhắn của User vào database
        await db.addMessage(conversationId, 'user', message, model);

        // Gọi OpenRouter API với chế độ stream
        const openRouterResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
                "Content-Type": "application/json",
                "HTTP-Referer": `http://localhost:${PORT}`,
                "X-Title": "ChatGPT Clone App"
            },
            body: JSON.stringify({
                model: model || "google/gemini-2.5-flash",
                messages: messagesContext,
                stream: true,
                max_tokens: 4096
            })
        });

        if (!openRouterResponse.ok) {
            const errText = await openRouterResponse.text();
            throw new Error(`Lỗi OpenRouter API: ${openRouterResponse.status} - ${errText}`);
        }

        // Thiết lập Headers cho cơ chế Server-Sent Events (SSE) để truyền dữ liệu về Frontend
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('Connection', 'keep-alive');

        const reader = openRouterResponse.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let assistantMessage = "";

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop(); // Giữ lại dòng chưa hoàn chỉnh cuối cùng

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
                        const text = parsed.choices?.[0]?.delta?.content || "";
                        if (text) {
                            assistantMessage += text;
                            res.write(`data: ${JSON.stringify({ text })}\n\n`);
                        }
                    } catch (e) {
                        // Bỏ qua dòng bị lỗi JSON do chưa tải hết dòng
                    }
                }
            }
        }

        // Xử lý nốt dòng còn lại trong buffer nếu có
        if (buffer && buffer.startsWith("data: ")) {
            const dataStr = buffer.slice(6).trim();
            if (dataStr !== "[DONE]") {
                try {
                    const parsed = JSON.parse(dataStr);
                    const text = parsed.choices?.[0]?.delta?.content || "";
                    if (text) {
                        assistantMessage += text;
                        res.write(`data: ${JSON.stringify({ text })}\n\n`);
                    }
                } catch (e) {}
            }
        }

        // Lưu câu trả lời của AI vào SQLite sau khi đã nhận toàn bộ
        if (assistantMessage) {
            await db.addMessage(conversationId, 'assistant', assistantMessage, model);
        }

        res.write("data: [DONE]\n\n");
        res.end();

    } catch (err) {
        console.error("Lỗi xử lý API /api/chat:", err);
        if (!res.headersSent) {
            res.status(500).json({ error: err.message });
        } else {
            res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
            res.end();
        }
    }
});

// Chuyển hướng tất cả request khác về giao diện Frontend (Single Page App)
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
    console.log(`Server đang chạy tại http://localhost:${PORT}`);
});
