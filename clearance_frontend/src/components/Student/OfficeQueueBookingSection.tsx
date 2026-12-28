import React, { useState, useEffect, useMemo } from 'react';
import {
  Card, Table, Tag, Button, Typography, Space, Modal, Form, Input,
  Select, Alert, Row, Col, message, Empty,
} from 'antd';
import {
  PlusOutlined, ClockCircleOutlined, CheckCircleOutlined,
  CloseCircleOutlined, EnvironmentOutlined, QrcodeOutlined,
} from '@ant-design/icons';
import type { User, ClearanceForm } from '../../types';
import { apiFetch } from '../../utils/api';

const { Title, Text } = Typography;

const normalizeRole = (value: string) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

interface OfficeQueueProps {
  user: User | null;
  form: ClearanceForm | null;
  workflow?: any[];
}

interface AppointmentRecord {
  id: number;
  ref: string;
  office_name: string;
  location: string;
  date: string;
  time_slot: string;
  purpose: string;
  token_number: string;
  status: string;
  created_at: string;
}

const FALLBACK_OFFICES = [
  { label: '📚 Main Library', value: 'Main Library', location: 'Central Library Complex' },
  { label: '🎓 Department Head', value: 'Department Head', location: 'Engineering Block 03' },
  { label: '🏠 Dormitory Proctor', value: 'Dormitory Proctor', location: 'Residence Blocks' },
  { label: '🍱 Cafeteria Office', value: 'Cafeteria Office', location: 'Student Dining Hall A' },
  { label: '🛡️ Campus Police', value: 'Campus Police', location: 'Main Gate Security Office' },
  { label: '🤝 Cost Sharing Office', value: 'Cost Sharing Office', location: 'Administration Building, Floor 2' },
  { label: '🎓 Registrar Office', value: 'Registrar Office', location: 'Main Senate Building, Floor 1' },
];

const TIME_SLOTS = [
  { label: '08:30 AM - 09:30 AM', value: '08:30 - 09:30' },
  { label: '09:30 AM - 10:30 AM', value: '09:30 - 10:30' },
  { label: '10:30 AM - 11:30 AM', value: '10:30 - 11:30' },
  { label: '02:00 PM - 03:00 PM', value: '14:00 - 15:00' },
  { label: '03:00 PM - 04:00 PM', value: '15:00 - 16:00' },
  { label: '04:00 PM - 05:00 PM', value: '16:00 - 17:00' },
];

export const OfficeQueueBookingSection: React.FC<OfficeQueueProps> = ({
  user,
  form,
  workflow,
}) => {
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localWorkflow, setLocalWorkflow] = useState<any[]>([]);
  const [formInstance] = Form.useForm();

  // ✅ Self-fetch workflow if parent didn't pass it
  useEffect(() => {
    loadAppointments();
    if (!workflow || workflow.length === 0) {
      apiFetch('student/dashboard')
        .then((res) => setLocalWorkflow(res?.workflow || []))
        .catch(() => {});
    }
  }, []);

  const effectiveWorkflow = workflow && workflow.length > 0 ? workflow : localWorkflow;

  // ✅ Build dynamic offices from active Workflow Steps
  const officeOptions = useMemo(() => {
    const dynamic = (effectiveWorkflow || [])
      .filter((step) => step && step.is_active !== false)
      .map((step) => {
        const roleKey = normalizeRole(step.role_required);
        if (!roleKey || roleKey === 'student' || roleKey === 'admin') return null;
        return {
          label: step.name || roleKey.replace(/_/g, ' ').toUpperCase(),
          value: step.name || roleKey.replace(/_/g, ' ').toUpperCase(),
          location: step.building || 'MAU Main Campus',
        };
      })
      .filter(Boolean) as { label: string; value: string; location: string }[];

    return dynamic.length > 0 ? dynamic : FALLBACK_OFFICES;
  }, [effectiveWorkflow]);

  const loadAppointments = async () => {
    setLoading(true);
    try {
      const data = await apiFetch('appointments');
      setAppointments(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const openModal = () => {
    const first = officeOptions[0];
    formInstance.resetFields();
    formInstance.setFieldsValue({
      office_name: first?.value,
      location: first?.location || '',
      time_slot: TIME_SLOTS[0].value,
      date: new Date().toISOString().split('T')[0],
      purpose: 'Clearance document verification',
    });
    setIsModalOpen(true);
  };

  const handleOfficeChange = (val: string) => {
    const found = officeOptions.find((o) => o.value === val);
    if (found) {
      formInstance.setFieldsValue({ location: found.location });
    }
  };

  const handleBookAppointment = async (values: any) => {
    setSubmitting(true);
    try {
      const res = await apiFetch('appointments', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      message.success(
        `Queue booked! Your Token: ${res?.appointment?.token_number || 'Generated'}`
      );
      setIsModalOpen(false);
      formInstance.resetFields();
      loadAppointments();
    } catch (err: any) {
      message.error(err.message || 'Failed to book office queue');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusTag = (status: string) => {
    switch (status) {
      case 'checked_in':
        return <Tag color="processing" icon={<ClockCircleOutlined />}>Checked In</Tag>;
      case 'completed':
        return <Tag color="success" icon={<CheckCircleOutlined />}>Completed</Tag>;
      case 'cancelled':
        return <Tag color="error" icon={<CloseCircleOutlined />}>Cancelled</Tag>;
      default:
        return <Tag color="blue" icon={<ClockCircleOutlined />}>Confirmed</Tag>;
    }
  };

  const columns = [
    {
      title: 'Queue Token',
      dataIndex: 'token_number',
      key: 'token_number',
      render: (t: string) => (
        <Tag color="gold" style={{ fontWeight: 800, fontSize: 13, padding: '4px 10px', borderRadius: 8 }}>
          <QrcodeOutlined style={{ marginRight: 4 }} />
          {t}
        </Tag>
      ),
    },
    {
      title: 'Appeal / Booking Ref',
      dataIndex: 'ref',
      key: 'ref',
      render: (r: string) => <Text code>{r}</Text>,
    },
    {
      title: 'Target Office',
      dataIndex: 'office_name',
      key: 'office_name',
      render: (o: string, record: AppointmentRecord) => (
        <div>
          <Text strong>{o}</Text>
          {record.location && (
            <div style={{ fontSize: 11, color: '#64748b' }}>
              <EnvironmentOutlined /> {record.location}
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Scheduled Date & Time',
      key: 'schedule',
      render: (_: any, record: AppointmentRecord) => (
        <div>
          <Text strong style={{ fontSize: 13 }}>{record.date}</Text>
          <div style={{ fontSize: 11, color: '#64748b' }}>{record.time_slot}</div>
        </div>
      ),
    },
    {
      title: 'Purpose',
      dataIndex: 'purpose',
      key: 'purpose',
      render: (p: string) => <Text style={{ fontSize: 12 }}>{p}</Text>,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (st: string) => getStatusTag(st),
    },
  ];

  return (
    <div>
      <Card
        style={{
          borderRadius: 20,
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 20px rgba(0,0,0,0.03)',
          marginBottom: 24,
        }}
        styles={{ body: { padding: 24 } }}
      >
        <Row justify="space-between" align="middle" style={{ marginBottom: 20 }}>
          <Col xs={24} sm={16}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  background: 'rgba(16, 185, 129, 0.12)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#10b981',
                  fontSize: 22,
                }}
              >
                <ClockCircleOutlined />
              </div>
              <div>
                <Title level={4} style={{ margin: 0, fontWeight: 800 }}>
                  Office Queue & Appointment Booking
                </Title>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  Skip long lines! Book a digital queue token before visiting any clearance office.
                </Text>
              </div>
            </div>
          </Col>
          <Col xs={24} sm={8} style={{ textAlign: 'right', marginTop: 12 }}>
            <Button
              type="primary"
              icon={<PlusOutlined />}
              onClick={openModal}
              style={{
                borderRadius: 10,
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                border: 'none',
                fontWeight: 700,
              }}
            >
              Book Office Queue
            </Button>
          </Col>
        </Row>

        <Alert
          type="info"
          showIcon
          title="Digital Token Policy"
          description="Arrive at the office 5 minutes before your scheduled time slot and show your Queue Token to the clearance officer."
          style={{ marginBottom: 20, borderRadius: 12 }}
        />

        <Table
          columns={columns}
          dataSource={appointments}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 6 }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No office queues booked yet. Click 'Book Office Queue' to get a token."
              />
            ),
          }}
        />
      </Card>

      {/* BOOKING MODAL */}
      <Modal
        title={
          <Space>
            <ClockCircleOutlined style={{ color: '#10b981' }} />
            <span>Book Clearance Office Queue</span>
          </Space>
        }
        open={isModalOpen}
        onCancel={() => setIsModalOpen(false)}
        footer={null}
        width={600}
        destroyOnClose
      >
        <Form
          form={formInstance}
          layout="vertical"
          onFinish={handleBookAppointment}
          style={{ marginTop: 16 }}
        >
          <Form.Item
            name="office_name"
            label="Select Target Office"
            rules={[{ required: true, message: 'Please select office' }]}
          >
            <Select
              size="large"
              style={{ borderRadius: 8 }}
              options={officeOptions}
              onChange={handleOfficeChange}
              placeholder="Choose office"
            />
          </Form.Item>

          <Form.Item
            name="location"
            label="Office Location / Building"
            rules={[{ required: true, message: 'Location required' }]}
          >
            <Input
              size="large"
              placeholder="e.g. Central Library Complex"
              style={{ borderRadius: 8 }}
            />
          </Form.Item>

          <Row gutter={16}>
            <Col span={12}>
              <Form.Item
                name="date"
                label="Appointment Date"
                rules={[{ required: true, message: 'Select date' }]}
              >
                <Input
                  type="date"
                  size="large"
                  style={{ borderRadius: 8 }}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                name="time_slot"
                label="Time Slot"
                rules={[{ required: true, message: 'Select time slot' }]}
              >
                <Select
                  size="large"
                  style={{ borderRadius: 8 }}
                  options={TIME_SLOTS}
                />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item
            name="purpose"
            label="Purpose of Visit"
            rules={[{ required: true, message: 'Please state purpose' }]}
          >
            <Input.TextArea
              rows={2}
              placeholder="e.g. Submit lost book receipt / Thesis sign-off"
              style={{ borderRadius: 8 }}
            />
          </Form.Item>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 16 }}>
            <Button onClick={() => setIsModalOpen(false)} style={{ borderRadius: 8 }}>
              Cancel
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={submitting}
              style={{
                borderRadius: 8,
                background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                border: 'none',
                fontWeight: 700,
              }}
            >
              Generate Queue Token
            </Button>
          </div>
        </Form>
      </Modal>
    </div>
  );
};

export default OfficeQueueBookingSection;