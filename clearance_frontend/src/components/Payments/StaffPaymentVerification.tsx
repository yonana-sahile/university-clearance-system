import React, { useState, useEffect, useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Card, Table, Tag, Button, Modal, Typography, Input, Space, message } from 'antd';
import {
  CheckOutlined, CloseOutlined, SearchOutlined, DollarOutlined,
  CheckCircleOutlined, ClockCircleOutlined, ReloadOutlined
} from '@ant-design/icons';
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadPayments = async () => {
    setLoading(true);
    try {
      // ✅ Fetch BOTH pending and verified so Chapa auto-verified payments show up
      const [pendingRes, verifiedRes] = await Promise.all([
        apiFetch('payment/pending').catch(() => []),
        apiFetch('payment/verified').catch(() => []),
      ]);

      const pending = Array.isArray(pendingRes) ? pendingRes : [];
      const verified = Array.isArray(verifiedRes) ? verifiedRes : [];

      // Tag missing statuses so the table renders correctly
      const combined = [
        ...pending.map((p: any) => ({ ...p, status: p.status || 'pending' })),
        ...verified.map((p: any) => ({ ...p, status: p.status || 'verified' })),
      ];

      // Dedupe by id (in case backend returns same row twice)
      const deduped = Array.from(new Map(combined.map((p: any) => [p.id, p])).values());
      setPayments(deduped as PaymentRecord[]);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (record: PaymentRecord) => {
    try {
      await apiFetch(`payment/verify/${record.id}`, {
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
    if (!rejectionReason.trim()) {
      message.warning('Please provide a rejection reason.');
      return;
    }
    try {
      await apiFetch(`payment/verify/${record.id}`, {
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

  // ✅ No client-side role filter — backend already filters pending/verified by role.
  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return payments.filter((p: any) =>
      (p.student_name || '').toLowerCase().includes(q) ||
      (p.student_id || '').toLowerCase().includes(q) ||
      (p.transaction_id || '').toLowerCase().includes(q)
    );
  }, [payments, search]);

  const columns = [
    {
      title: 'Student Name',
      dataIndex: 'student_name',
      key: 'student_name',
      render: (txt: string, record: any) => (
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
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (st: string) => {
        if (st === 'verified') return <Tag color="success" icon={<CheckCircleOutlined />}>Verified</Tag>;
        if (st === 'rejected') return <Tag color="error">Rejected</Tag>;
        return <Tag color="warning" icon={<ClockCircleOutlined />}>Pending</Tag>;
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: any, record: any) => (
        <Space>
          {record.status === 'pending' && (
            <>
              <Button
                type="primary"
                size="small"
                icon={<CheckOutlined />}
                onClick={() => handleApprove(record)}
                style={{ background: '#10b981', border: 'none' }}
              >
                Approve
              </Button>
              <Button
                danger
                size="small"
                icon={<CloseOutlined />}
                onClick={() => setSelectedPayment(record)}
              >
                Reject
              </Button>
            </>
          )}
          {record.status === 'verified' && (
            <Text type="success" style={{ fontSize: 12 }}>
              Verified{record.verified_by_name ? ` by ${record.verified_by_name}` : ''}
            </Text>
          )}
          {record.status === 'rejected' && (
            <Text type="danger" style={{ fontSize: 12 }}>Rejected</Text>
          )}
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
            Payment Receipts Queue{' '}
            {!isAdmin && role ? `(${role.replace(/_/g, ' ').toUpperCase()})` : ''}
          </span>
        </Space>
      }
      extra={
        <Button icon={<ReloadOutlined />} onClick={loadPayments} loading={loading}>
          Refresh
        </Button>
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
        locale={{ emptyText: 'No payments found for your office.' }}
      />

      {/* REJECT MODAL */}
      <Modal
        title="Reject Payment Receipt"
        open={!!selectedPayment}
        onCancel={() => { setSelectedPayment(null); setRejectionReason(''); }}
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