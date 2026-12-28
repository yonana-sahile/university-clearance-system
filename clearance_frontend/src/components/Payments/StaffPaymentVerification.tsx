import React, { useState, useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Card, Table, Tag, Button, Modal, Typography, Input, Space, message } from 'antd';
import { CheckOutlined, CloseOutlined, SearchOutlined, DollarOutlined } from '@ant-design/icons';
import { apiFetch, getSession } from '../../utils/api';
import type { PaymentRecord } from '../../types';

const { Text, Paragraph } = Typography;

const normalizeRole = (value: string) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

export default function StaffPaymentVerification() {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPayment, setSelectedPayment] = useState<PaymentRecord | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [search, setSearch] = useState('');

  const params = useParams();
  const user = getSession();
  const urlRole =
    (params.staffRole as string | undefined) ||
    (params.role as string | undefined) ||
    (params.staffRoleName as string | undefined) ||
    '';
  const role = normalizeRole(urlRole || user?.role || '');
  const isAdmin = role === 'admin';

  useEffect(() => {
    loadPayments();
  }, []);

  const loadPayments = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('payment/pending/');
      setPayments(Array.isArray(res) ? res : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (record: PaymentRecord) => {
    try {
      await apiFetch(`payment/verify/${record.id}/`, {
        method: 'POST',
        body: JSON.stringify({ action: 'approve' }),
      });
      message.success(`Payment transaction ${record.transaction_id} verified & approved!`);
      loadPayments();
      setSelectedPayment(null);
    } catch (err: any) {
      message.error(err.message || 'Verification failed.');
    }
  };

  const handleReject = async (record: PaymentRecord) => {
    try {
      await apiFetch(`payment/verify/${record.id}/`, {
        method: 'POST',
        body: JSON.stringify({ action: 'reject', reason: rejectionReason }),
      });
      message.warning(`Payment ${record.transaction_id} rejected.`);
      loadPayments();
      setSelectedPayment(null);
      setRejectionReason('');
    } catch (err: any) {
      message.error(err.message || 'Rejection failed.');
    }
  };

  // ✅ Filter by staff role (admin sees all)
  const rolePayments = useMemo(() => {
    if (isAdmin) return payments;
    return payments.filter((p) => normalizeRole(p.department_type) === role);
  }, [payments, role, isAdmin]);

  const filtered = rolePayments.filter(
    (p) =>
      (p.student_name || '').toLowerCase().includes(search.toLowerCase()) ||
      (p.student_id || '').toLowerCase().includes(search.toLowerCase()) ||
      (p.transaction_id || '').toLowerCase().includes(search.toLowerCase())
  );

  const columns = [
    {
      title: 'Student Name',
      dataIndex: 'student_name',
      key: 'student_name',
      render: (txt: string, record: PaymentRecord) => (
        <div>
          <Text strong>{txt}</Text>
          <div style={{ fontSize: 11, color: '#64748b' }}>ID: {record.student_id}</div>
        </div>
      ),
    },
    {
      title: 'Department',
      dataIndex: 'department_type',
      key: 'department_type',
      render: (d: string) => (
        <Tag color="purple">{normalizeRole(d).replace(/_/g, ' ').toUpperCase()}</Tag>
      ),
    },
    {
      title: 'Transaction Ref',
      dataIndex: 'transaction_id',
      key: 'transaction_id',
      render: (t: string) => <Text code>{t}</Text>,
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      key: 'amount',
      render: (amt: number) => <Text strong style={{ color: '#10b981' }}>{amt} ETB</Text>,
    },
    {
      title: 'Date Submitted',
      dataIndex: 'payment_date',
      key: 'payment_date',
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: any, record: PaymentRecord) => (
        <Space>
          <Button
            type="primary"
            size="small"
            icon={<CheckOutlined />}
            onClick={() => handleApprove(record)}
            style={{ background: '#10b981', border: 'none' }}
          >
            Approve Receipt
          </Button>
          <Button
            danger
            size="small"
            icon={<CloseOutlined />}
            onClick={() => setSelectedPayment(record)}
          >
            Reject
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <Card
      title={
        <Space>
          <DollarOutlined style={{ color: '#10b981' }} />
          <span>
            Pending Payment Receipts Verification Queue{' '}
            {!isAdmin && role ? `(${role.replace(/_/g, ' ').toUpperCase()})` : ''}
          </span>
        </Space>
      }
      style={{ borderRadius: 16 }}
    >
      <Input
        prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
        placeholder="Search by student name, student ID, or transaction reference..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ marginBottom: 16, borderRadius: 10, maxWidth: 400 }}
      />

      <Table
        columns={columns}
        dataSource={filtered}
        rowKey="id"
        loading={loading}
        pagination={{ pageSize: 8 }}
        locale={{ emptyText: 'No pending payments for your office.' }}
      />

      {/* REJECT MODAL */}
      <Modal
        title="Reject Payment Receipt"
        open={!!selectedPayment}
        onCancel={() => setSelectedPayment(null)}
        onOk={() => selectedPayment && handleReject(selectedPayment)}
        okText="Confirm Rejection"
        okButtonProps={{ danger: true }}
      >
        <Paragraph>Please state the reason for rejecting this payment receipt:</Paragraph>
        <Input.TextArea
          rows={3}
          value={rejectionReason}
          onChange={(e) => setRejectionReason(e.target.value)}
          placeholder="e.g. Invalid reference number, transaction amount mismatch..."
        />
      </Modal>
    </Card>
  );
}