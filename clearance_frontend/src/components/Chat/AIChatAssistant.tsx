import React, { useState } from 'react';
import { Input, Button, Avatar, Typography, Tag, Spin } from 'antd';
import { SendOutlined, RobotOutlined, UserOutlined } from '@ant-design/icons';
import { apiFetch } from '../../utils/api';

const { Text } = Typography;

interface ChatMsg {
  sender: 'ai' | 'user';
  text: string;
  time: string;
}

const formatTime = () =>
  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const AIChatAssistant: React.FC = () => {
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      sender: 'ai',
      text: 'Selam! I am the Mekdela Amba University AI Clearance Assistant. How can I assist you with your clearance steps, fines, or Registrar approval today?',
      time: formatTime(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const userMsg: ChatMsg = {
      sender: 'user',
      text,
      time: formatTime(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await apiFetch('ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });

      const replyText =
        typeof res?.reply === 'string' && res.reply.trim()
          ? res.reply.trim()
          : 'Sorry, I could not generate a response.';

      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: replyText,
          time: formatTime(),
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'ai',
          text: err?.message || 'AI assistant is unavailable right now.',
          time: formatTime(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fafafa', borderRadius: 12 }}>
      <div
        style={{
          padding: '12px 16px',
          background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)',
          color: '#fff',
          borderRadius: '12px 12px 0 0',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Avatar icon={<RobotOutlined />} style={{ background: '#3b82f6' }} />
        <div>
          <div style={{ fontWeight: 800, fontSize: 14 }}>MAU AI Clearance Assistant</div>
          <Tag color="green" style={{ fontSize: 10, margin: 0 }}>
            {loading ? 'Thinking...' : '⚡ Online 24/7'}
          </Tag>
        </div>
      </div>

      <div style={{ flex: 1, padding: 12, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {messages.map((m, idx) => (
          <div
            key={idx}
            style={{
              alignSelf: m.sender === 'user' ? 'flex-end' : 'flex-start',
              maxWidth: '85%',
              display: 'flex',
              gap: 8,
              flexDirection: m.sender === 'user' ? 'row-reverse' : 'row',
            }}
          >
            <Avatar
              size="small"
              icon={m.sender === 'user' ? <UserOutlined /> : <RobotOutlined />}
              style={{ background: m.sender === 'user' ? '#2563eb' : '#3b82f6' }}
            />
            <div
              style={{
                background: m.sender === 'user' ? '#2563eb' : '#ffffff',
                color: m.sender === 'user' ? '#ffffff' : '#0f172a',
                padding: '10px 14px',
                borderRadius: m.sender === 'user' ? '14px 14px 2px 14px' : '14px 14px 14px 2px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                fontSize: 13,
                whiteSpace: 'pre-wrap',
              }}
            >
              {m.text}
              <div style={{ fontSize: 9, opacity: 0.7, textAlign: 'right', marginTop: 4 }}>{m.time}</div>
            </div>
          </div>
        ))}

        {loading && (
          <div style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px' }}>
            <Spin size="small" />
            <Text type="secondary" style={{ fontSize: 12 }}>AI is checking your clearance data...</Text>
          </div>
        )}
      </div>

      <div
        style={{
          padding: 12,
          borderTop: '1px solid #e2e8f0',
          background: '#ffffff',
          borderRadius: '0 0 12px 12px',
          display: 'flex',
          gap: 8,
        }}
      >
        <Input
          placeholder="Ask AI about clearance, Telebirr payment, or offices..."
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onPressEnter={handleSend}
          disabled={loading}
          style={{ borderRadius: 20 }}
        />
        <Button
          type="primary"
          shape="circle"
          icon={<SendOutlined />}
          onClick={handleSend}
          loading={loading}
          style={{ background: '#2563eb' }}
        />
      </div>
    </div>
  );
};

export default AIChatAssistant;
