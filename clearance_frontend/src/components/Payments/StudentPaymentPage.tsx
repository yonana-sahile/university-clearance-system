import React, { useState, useEffect, useMemo } from 'react';
import {
  Card, Row, Col, Typography, Form, Input, Button, Select, Table, Tag, message, Divider
} from 'antd';
import {
  DollarOutlined, CopyOutlined, CheckCircleOutlined, ClockCircleOutlined, RocketOutlined
} from '@ant-design/icons';
import { apiFetch, getSession } from '../../utils/api';
import type { PaymentMethod, PaymentRecord } from '../../types';

const { Title, Text, Paragraph } = Typography;

const normalizeRole = (value: string) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

const FALLBACK_DEPARTMENTS = [
  { label: '📚 Library Overdue Book Fine', value: 'librarian' },
  { label: '🏠 Dormitory Room Damage Fee', value: 'dormitory' },
  { label: '🍽️ Cafeteria Ticket Due', value: 'cafeteria' },
  { label: '⚽ Sports Equipment Loss', value: 'sport_officer' },
];

const ROLE_ICONS: Record<string, string> = {
  librarian: '📚',
  cooperationsharing: '📄',
  departmenthead: '🎓',
  dormitory: '🏠',
  cafeteria: '🍽️',
  campuspolice: '🛡️',
  psychology: '🧠',
  sport_officer: '⚽',
  sportmaster: '⚽',
  dopcordinator: '📜',
  studentaffairs: '🏛️',
  registrar: '🎓',
};

export default function StudentPaymentPage() {
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [workflow, setWorkflow] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [chapaLoading, setChapaLoading] = useState(false);
  const [form] = Form.useForm();
  const user = getSession();

  useEffect(() => {
    loadPaymentData();
    loadWorkflow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadWorkflow = async () => {
    try {
      const res = await apiFetch('student/dashboard');
      setWorkflow(res?.workflow || []);
    } catch (err) {
      console.error('Failed to load workflow', err);
    }
  };

  // ✅ Dynamic department options from active workflow steps
  const departmentOptions = useMemo(() => {
    const dynamic = Array.from(
      new Map(
        (workflow || [])
          .filter((step) => step && step.is_active !== false)
          .map((step) => {
            const value = normalizeRole(step.role_required);
            if (!value || value === 'student' || value === 'admin') return null;
            const icon = ROLE_ICONS[value] || '🏢';
            const label = `${icon} ${step.name || value.replace(/_/g, ' ').toUpperCase()}`;
            return [value, { label, value }];
          })
          .filter(Boolean) as [string, { label: string; value: string }][]
      ).values()
    );

    return dynamic.length > 0 ? dynamic : FALLBACK_DEPARTMENTS;
  }, [workflow]);

  const loadPaymentData = async () => {
    setLoading(true);
    try {
      const pmList = await apiFetch('payment/methods');
      const list = Array.isArray(pmList) ? pmList : [];
      setMethods(list);
      if (list.length > 0) setSelectedMethod(list[0]);

      const [pending, verified] = await Promise.all([
        apiFetch('payment/pending').catch(() => []),
        apiFetch('payment/verified').catch(() => []),
      ]);

      const allPayments = [
        ...(Array.isArray(pending) ? pending : []),
        ...(Array.isArray(verified) ? verified : []),
      ];
      setPayments(allPayments);
    } catch (err) {
      console.error(err);
      message.error('Failed to load payment data.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    message.success('Account number copied to clipboard!');
  };

  // ✅ Dynamic Chapa payment using currently selected form values
  const handleChapaPayment = async () => {
    try {
      const values = await form.validateFields(['department_type', 'amount']);
      setChapaLoading(true);

      const data = await apiFetch('payment/initiate-chapa', {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(values.amount || 350),
          department_type: normalizeRole(values.department_type),
        }),
      });

      if (data.checkout_url) {
        window.location.href = data.checkout_url;
      } else {
        message.error('Failed to get checkout URL.');
      }
    } catch (err: any) {
      if (err?.errorFields) return; // form validation error already shown
      message.error(err.message || 'Failed to start automated payment.');
    } finally {
      setChapaLoading(false);
    }
  };

  const handleSubmitPayment = async (values: any) => {
    setLoading(true);
    try {
      await apiFetch('payment/submit', {
        method: 'POST',
        body: JSON.stringify({
          student_id: user?.id_number || 'AAA1234',
          student_name: user?.full_name || 'Yonas Sahile',
          department_type: normalizeRole(values.department_type),
          amount: Number(values.amount),
          payment_method_id: selectedMethod?.id,
          transaction_id: values.transaction_id,
          phone_number: values.phone_number,
        }),
      });

      message.success('Payment receipt submitted for department verification!');
      form.resetFields();
      loadPaymentData();
    } catch (err: any) {
      message.error(err.message || 'Failed to submit payment.');
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    {
      title: 'Transaction Reference',
      dataIndex: 'transaction_id',
      key: 'transaction_id',
      render: (txt: string) => <Text strong style={{ color: '#2563eb' }}>{txt}</Text>,
    },
    {
      title: 'Department',
      dataIndex: 'department_type',
      key: 'department_type',
      render: (d: string) => {
        const norm = normalizeRole(d);
        const found = departmentOptions.find((o) => o.value === norm);
        return <Tag color="blue">{found?.label || norm.toUpperCase()}</Tag>;
      },
    },
    {
      title: 'Amount (ETB)',
      dataIndex: 'amount',
      key: 'amount',
      render: (amt: number) => <Text strong>{amt} ETB</Text>,
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (st: string) => {
        if (st === 'verified') return <Tag color="success"><CheckCircleOutlined /> Verified</Tag>;
        if (st === 'rejected') return <Tag color="error">Rejected</Tag>;
        return <Tag color="warning"><ClockCircleOutlined /> Pending Verification</Tag>;
      },
    },
    {
      title: 'Date Submitted',
      dataIndex: 'payment_date',
      key: 'payment_date',
    },
  ];

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', padding: '32px 16px' }}>
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <Title level={2} style={{ fontWeight: 800, marginBottom: 8 }}>
          Department Fee & Dues Payment Portal
        </Title>
        <Text type="secondary" style={{ fontSize: 16 }}>
          Settle fines, damage fees, or department dues directly via Mobile Money or Bank Transfer
        </Text>
      </div>

      {/* ✅ AUTOMATED PAYMENT CARD (uses selected department/amount from form) */}
      <Card
        style={{
          borderRadius: 16,
          marginBottom: 24,
          background: 'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)',
          border: 'none',
        }}
        styles={{ body: { padding: '28px 24px' } }}
      >
        <Row align="middle" justify="space-between" gutter={[16, 16]}>
          <Col xs={24} md={16}>
            <Title level={4} style={{ color: '#fff', margin: 0, fontWeight: 800 }}>
              Pay Instantly Online
            </Title>
            <Text style={{ color: '#bfdbfe', fontSize: 14 }}>
              Select the department & amount below first, then click Pay Now. Payment updates clearance automatically.
            </Text>
          </Col>
          <Col xs={24} md={8} style={{ textAlign: 'right' }}>
            <Button
              type="primary"
              size="large"
              icon={<RocketOutlined />}
              loading={chapaLoading}
              onClick={handleChapaPayment}
              style={{
                height: 48,
                borderRadius: 12,
                background: '#10b981',
                border: 'none',
                fontWeight: 700,
                boxShadow: '0 4px 12px rgba(16, 185, 129, 0.4)',
                width: '100%',
              }}
            >
              Pay Now (Automated)
            </Button>
          </Col>
        </Row>
      </Card>

      <Divider style={{ margin: '32px 0' }}>
        <Text type="secondary" style={{ fontSize: 12, fontWeight: 600 }}>OR MANUAL PAYMENT</Text>
      </Divider>

      <Row gutter={[24, 24]}>
        {/* PAYMENT METHOD SELECTION & INSTRUCTIONS */}
        <Col xs={24} md={12}>
          <Card title="1. SELECT PAYMENT METHOD" style={{ borderRadius: 16 }}>
            <Form.Item label="Payment Gateway">
              <Select
                size="large"
                value={selectedMethod?.id}
                onChange={(id) => setSelectedMethod(methods.find((m) => m.id === id) || null)}
                options={methods.map((m) => ({ label: m.name, value: m.id }))}
                style={{ borderRadius: 10 }}
              />
            </Form.Item>

            {selectedMethod && (
              <div style={{ background: '#f8fafc', padding: 20, borderRadius: 12, border: '1px solid #e2e8f0', marginTop: 16 }}>
                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>ACCOUNT NAME</Text>
                <div style={{ fontWeight: 700, fontSize: 16, marginBottom: 12 }}>{selectedMethod.account_name}</div>

                <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>ACCOUNT / PHONE NUMBER</Text>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#ffffff', padding: '8px 14px', borderRadius: 8, border: '1px solid #cbd5e1' }}>
                  <span style={{ fontWeight: 800, fontSize: 18, color: '#2563eb' }}>{selectedMethod.account_number}</span>
                  <Button type="text" icon={<CopyOutlined />} onClick={() => handleCopy(selectedMethod.account_number)}>Copy</Button>
                </div>

                <div style={{ marginTop: 16 }}>
                  <Text type="secondary" style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>INSTRUCTIONS</Text>
                  <Paragraph style={{ whiteSpace: 'pre-line', fontSize: 13, color: '#475569', margin: 0 }}>
                    {selectedMethod.instructions}
                  </Paragraph>
                </div>
              </div>
            )}
          </Card>
        </Col>

        {/* SUBMIT RECEIPT FORM */}
        <Col xs={24} md={12}>
          <Card title="2. SUBMIT MANUAL RECEIPT" style={{ borderRadius: 16 }}>
            <Form
              form={form}
              layout="vertical"
              onFinish={handleSubmitPayment}
              initialValues={{ amount: 350, department_type: departmentOptions[0]?.value }}
            >
              <Form.Item
                name="department_type"
                label="Department Due Requiring Clearance"
                rules={[{ required: true, message: 'Please select department' }]}
              >
                <Select
                  size="large"
                  options={departmentOptions}
                  style={{ borderRadius: 10 }}
                  placeholder="Select department"
                />
              </Form.Item>

              <Form.Item name="amount" label="Payment Amount (ETB)" rules={[{ required: true }]}>
                <Input size="large" prefix={<DollarOutlined />} style={{ borderRadius: 10 }} />
              </Form.Item>

              <Form.Item name="transaction_id" label="Transaction Ref / Reference Number" rules={[{ required: true }]}>
                <Input size="large" placeholder="e.g. PAY-CBE-982341 or Telebirr Ref" style={{ borderRadius: 10 }} />
              </Form.Item>

              <Form.Item name="phone_number" label="Payer Phone Number">
                <Input size="large" placeholder="0967005077" style={{ borderRadius: 10 }} />
              </Form.Item>

              <Button
                type="primary"
                htmlType="submit"
                size="large"
                block
                loading={loading}
                icon={<CheckCircleOutlined />}
                style={{
                  height: 48,
                  borderRadius: 12,
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  fontWeight: 700,
                  border: 'none',
                  marginTop: 8,
                }}
              >
                Submit Receipt for Verification
              </Button>
            </Form>
          </Card>
        </Col>
      </Row>

      {/* MY PAYMENT HISTORY TABLE */}
      <Card title="MY SUBMITTED PAYMENT RECORDS" style={{ marginTop: 28, borderRadius: 16 }}>
        <Table
          columns={columns}
          dataSource={payments}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 5 }}
          locale={{ emptyText: 'No payments submitted yet.' }}
        />
      </Card>
    </div>
  );
}