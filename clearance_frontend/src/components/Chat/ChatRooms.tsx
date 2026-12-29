import React, { useState, useEffect } from 'react';
import { Card, Avatar, Badge, Typography, Spin, Input } from 'antd';
import { MessageOutlined, UserOutlined, SearchOutlined } from '@ant-design/icons';
import { apiFetch, getSession } from '../../utils/api';
import type { ChatRoom } from '../../types';

const { Text } = Typography;

interface Props {
  onSelectRoom: (room: ChatRoom) => void;
  selectedRoomId?: string | number;
}

export default function ChatRooms({ onSelectRoom, selectedRoomId }: Props) {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const user = getSession();
  const isStaff = !!(user && user.role && user.role !== 'student');

  useEffect(() => {
    loadRooms();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const loadRooms = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('chat/rooms/');
      setRooms(Array.isArray(res) ? res : res.rooms || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const filtered = rooms.filter(
    (r) =>
      (r.name || '').toLowerCase().includes(search.toLowerCase()) ||
      (r.student_name || '').toLowerCase().includes(search.toLowerCase()) ||
      (r.staff_name || '').toLowerCase().includes(search.toLowerCase())
  );

  // ✅ Role-aware display
  const displayTitle = (room: ChatRoom) => {
    if (isStaff) {
      return (
        (room as any).student_name ||
        (room as any).student?.full_name ||
        room.name ||
        room.staff_name ||
        'Student'
      );
    }
    return room.name || room.staff_name || room.student_name;
  };

  const displaySub = (room: ChatRoom) => {
    if (!isStaff) return null;
    return room.name || ((room as any).staff_role || '').replace(/_/g, ' ');
  };

  return (
    <Card
      title={
        <span style={{ fontWeight: 700 }}>
          <MessageOutlined style={{ color: '#2563eb', marginRight: 8 }} />
          Clearance Support Chat Rooms
        </span>
      }
      style={{ borderRadius: 16 }}
      styles={{ body: { padding: 12 } }}
    >
      <Input
        prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
        placeholder={isStaff ? 'Search student...' : 'Search conversation...'}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ marginBottom: 12, borderRadius: 10 }}
      />

      {loading ? (
        <div style={{ padding: 24, textAlign: 'center' }}>
          <Spin />
        </div>
      ) : filtered.length === 0 ? (
        <div style={{ padding: 24, textAlign: 'center', color: '#94a3b8', fontSize: 12 }}>
          {isStaff ? 'No student conversations yet.' : 'No support rooms yet.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {filtered.map((room: ChatRoom) => {
            const isSelected = room.id === selectedRoomId;
            const sub = displaySub(room);
            return (
              <div
                key={room.id}
                onClick={() => onSelectRoom(room)}
                style={{
                  padding: '12px 16px',
                  borderRadius: 12,
                  cursor: 'pointer',
                  background: isSelected
                    ? 'rgba(37, 99, 235, 0.08)'
                    : 'transparent',
                  borderLeft: isSelected ? '4px solid #2563eb' : '4px solid transparent',
                  transition: 'background 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <Badge count={room.unread_count}>
                  <Avatar
                    icon={<UserOutlined />}
                    style={{ background: '#2563eb' }}
                  />
                </Badge>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <Text strong style={{ fontSize: 13 }} ellipsis>
                      {displayTitle(room)}
                    </Text>
                    {room.last_message_time && (
                      <Text type="secondary" style={{ fontSize: 10 }}>
                        {new Date(room.last_message_time).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </Text>
                    )}
                  </div>
                  {sub && (
                    <Text
                      type="secondary"
                      style={{ fontSize: 10, display: 'block', color: '#2563eb', fontWeight: 600 }}
                    >
                      {sub}
                    </Text>
                  )}
                  <Text
                    type="secondary"
                    ellipsis
                    style={{ fontSize: 12, display: 'block' }}
                  >
                    {room.last_message || 'Start messaging...'}
                  </Text>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}