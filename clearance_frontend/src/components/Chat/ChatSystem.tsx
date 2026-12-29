import React, { useState, useEffect, useRef } from 'react';
import { Card, Input, Button, Avatar, Typography, Space, message } from 'antd';
import { SendOutlined, UserOutlined } from '@ant-design/icons';
import { apiFetch, getSession } from '../../utils/api';
import type { ChatMessage, ChatRoom } from '../../types';

const { Text } = Typography;

interface Props {
  room: ChatRoom;
  compact?: boolean;
}

export default function ChatSystem({ room, compact = false }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const user = getSession();
  const isStaff = !!(user && user.role && user.role !== 'student');

  const cardBodyHeight = compact ? 360 : 480;

  useEffect(() => {
    loadMessages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room?.id]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const loadMessages = async () => {
    setLoading(true);
    try {
      const res = await apiFetch(`chat/messages/${room.id}/`);
      setMessages(Array.isArray(res) ? res : res.messages || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    if (!inputText.trim()) return;
    const textToSend = inputText;
    setInputText('');

    const optimistic: ChatMessage = {
      id: Date.now(),
      room_id: room.id,
      content: textToSend,
      created_at: new Date().toISOString(),
      is_own: true,
      sender: {
        id: user?.id || 0,
        username: user?.username || 'user',
        full_name: user?.full_name || 'User',
        role: user?.role || 'student',
      },
    };

    setMessages((prev) => [...prev, optimistic]);

    try {
      await apiFetch('chat/send/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room_id: room.id, content: textToSend }),
      });
    } catch (err) {
      message.error('Failed to send message');
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
    }
  };

  const headerName = isStaff
    ? (room as any).student_name ||
      (room as any).student?.full_name ||
      room.name ||
      'Student'
    : room.name || room.staff_name || room.student_name;

  const headerSub = isStaff
    ? room.name || (room as any).staff_role?.replace(/_/g, ' ')
    : 'Online Support Assistant';

  return (
    <Card
      title={
        <Space>
          <Avatar icon={<UserOutlined />} style={{ background: '#2563eb' }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{headerName}</div>
            <Text type="secondary" style={{ fontSize: 11 }}>{headerSub}</Text>
          </div>
        </Space>
      }
      style={{ borderRadius: 16, flex: 1, display: 'flex', flexDirection: 'column' }}
      styles={{
        body: {
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          height: cardBodyHeight,
        },
      }}
    >
      <div
        style={{
          flex: 1,
          padding: 16,
          overflowY: 'auto',
          background: '#f8fafc',
        }}
      >
        {loading && (
          <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8' }}>
            Loading messages...
          </div>
        )}
        {messages.map((msg, idx) => {
          const isOwn = msg.is_own || msg.sender?.username === user?.username;
          return (
            <div
              key={msg.id ?? idx}
              style={{
                display: 'flex',
                justifyContent: isOwn ? 'flex-end' : 'flex-start',
                marginBottom: 12,
              }}
            >
              <div
                style={{
                  maxWidth: '75%',
                  padding: '10px 14px',
                  borderRadius: isOwn
                    ? '16px 16px 2px 16px'
                    : '16px 16px 16px 2px',
                  background: isOwn
                    ? 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)'
                    : '#ffffff',
                  color: isOwn ? '#ffffff' : '#1e293b',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
                  border: isOwn ? 'none' : '1px solid #e2e8f0',
                }}
              >
                <div
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    marginBottom: 2,
                    opacity: 0.8,
                  }}
                >
                  {msg.sender?.full_name || msg.sender?.username || 'Officer'}
                </div>
                <div style={{ fontSize: 13, lineHeight: 1.5 }}>{msg.content}</div>
                <div
                  style={{
                    fontSize: 9,
                    textAlign: 'right',
                    marginTop: 4,
                    opacity: 0.7,
                  }}
                >
                  {new Date(msg.created_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </div>
              </div>
            </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      <div
        style={{
          padding: 12,
          borderTop: '1px solid #e2e8f0',
          background: '#ffffff',
          display: 'flex',
          gap: 8,
          flexShrink: 0,
        }}
      >
        <Input
          size="large"
          placeholder="Type your message..."
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onPressEnter={handleSend}
          style={{ borderRadius: 20 }}
        />
        <Button
          type="primary"
          size="large"
          icon={<SendOutlined />}
          onClick={handleSend}
          style={{
            borderRadius: 20,
            background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
            border: 'none',
            padding: '0 20px',
          }}
        >
          Send
        </Button>
      </div>
    </Card>
  );
}