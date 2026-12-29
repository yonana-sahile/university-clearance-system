import React, { useState } from 'react';
import { Button, Popover, Badge, Tabs } from 'antd';
import { MessageOutlined, RobotOutlined, UserOutlined } from '@ant-design/icons';
import ChatRooms from './ChatRooms';
import ChatSystem from './ChatSystem';
import AIChatAssistant from './AIChatAssistant';
import type { ChatRoom } from '../../types';

export default function ChatButton() {
  const [open, setOpen] = useState(false);
  const [selectedRoom, setSelectedRoom] = useState<ChatRoom | null>(null);

  const content = (
    <div style={{ width: 380, height: 540 }}>
      <Tabs
        defaultActiveKey="ai"
        style={{ height: '100%' }}
        items={[
          {
            key: 'ai',
            label: (
              <span>
                <RobotOutlined style={{ marginRight: 6, color: '#2563eb' }} />
                AI Assistant
              </span>
            ),
            children: <AIChatAssistant />,
          },
          {
            key: 'staff',
            label: (
              <span>
                <UserOutlined style={{ marginRight: 6, color: '#16a34a' }} />
                Staff Support
              </span>
            ),
            children: selectedRoom ? (
              <div style={{ height: 470, display: 'flex', flexDirection: 'column' }}>
                <Button
                  type="link"
                  size="small"
                  onClick={() => setSelectedRoom(null)}
                  style={{ padding: 0, marginBottom: 8, alignSelf: 'flex-start' }}
                >
                  ← Back to Chat Rooms
                </Button>
                <ChatSystem room={selectedRoom} compact />
              </div>
            ) : (
              <ChatRooms onSelectRoom={(room) => setSelectedRoom(room)} />
            ),
          },
        ]}
      />
    </div>
  );

  return (
    <Popover
      content={content}
      trigger="click"
      open={open}
      onOpenChange={setOpen}
      placement="topRight"
    >
      {/* ✅ Fixed wrapper is the Popover anchor (not the fixed Button itself) */}
      <div
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          zIndex: 999,
          display: 'inline-block',
        }}
      >
        <Badge count={1} offset={[-4, 4]}>
          <Button
            type="primary"
            shape="circle"
            size="large"
            icon={<MessageOutlined style={{ fontSize: 22 }} />}
            style={{
              width: 58,
              height: 58,
              boxShadow: '0 8px 24px rgba(37, 99, 235, 0.4)',
              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
              border: 'none',
            }}
          />
        </Badge>
      </div>
    </Popover>
  );
}