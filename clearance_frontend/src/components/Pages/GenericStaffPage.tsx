import React, { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import {
  Card, Table, Tag, Button, Input, Typography, message, Modal, Space, Alert
} from 'antd';
import {
  CheckOutlined, SearchOutlined, CheckCircleOutlined,
  FilePdfOutlined, EyeOutlined, CloseCircleOutlined, ClockCircleOutlined,
  FileDoneOutlined
} from '@ant-design/icons';
import { apiFetch, getSession } from '../../utils/api';
import type { ClearanceForm } from '../../types';
import StaffChecklistManager from '../Staff/StaffChecklistManager';

const { Title, Text, Paragraph } = Typography;

// ✅ Normalizes any role string: "Sport Officer", "Sport_Officer" -> "sport_officer"
const normalizeRole = (value: string) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

export default function GenericStaffPage() {
  const [forms, setForms] = useState<ClearanceForm[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [approving, setApproving] = useState<number | null>(null);
  const [staffChecklist, setStaffChecklist] = useState<any[]>([]);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [selectedForm, setSelectedForm] = useState<ClearanceForm | null>(null);

  // ✅ Document verification queue state
  const [documents, setDocuments] = useState<any[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [docActionLoading, setDocActionLoading] = useState<number | null>(null);
  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [selectedDoc, setSelectedDoc] = useState<any | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  // ✅ NEW: Property Exit Pass validation queue state (dynamic for any workflow role)
  const [exitPasses, setExitPasses] = useState<any[]>([]);
  const [exitPassLoading, setExitPassLoading] = useState(true);
  const [isPassModalOpen, setIsPassModalOpen] = useState(false);
  const [selectedPass, setSelectedPass] = useState<any | null>(null);
  const [passNote, setPassNote] = useState('');
  const [validatingPassId, setValidatingPassId] = useState<number | null>(null);

  // ✅ URL param fallback — supports /:staffRole, /:role, /:staffRoleName
  const params = useParams();
  const user = getSession();

  const urlRole =
    (params.staffRole as string | undefined) ||
    (params.role as string | undefined) ||
    (params.staffRoleName as string | undefined) ||
    '';

  const role = normalizeRole(urlRole || user?.role || '');
  const roleLabel = role.replace(/_/g, ' ').toUpperCase() || 'STAFF';

  useEffect(() => {
    loadData();
    loadStaffChecklist();
    loadDocuments();
    loadExitPasses();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await apiFetch('forms');
      setForms(Array.isArray(data) ? data : []);
    } catch (err: any) {
      message.error(err.message || 'Failed to load forms');
    } finally {
      setLoading(false);
    }
  };

  const loadStaffChecklist = async () => {
    try {
      const data = await apiFetch('staff/checklist');
      setStaffChecklist(Array.isArray(data) ? data : []);
    } catch (err) { console.error(err); }
  };

  // ✅ Load documents targeted to this staff role
  const loadDocuments = async () => {
    setDocsLoading(true);
    try {
      const data = await apiFetch('staff/documents');
      setDocuments(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error('Failed to load staff documents:', err);
    } finally {
      setDocsLoading(false);
    }
  };

  // ✅ NEW: Load Property Exit Passes targeted to this staff role
  const loadExitPasses = async () => {
    setExitPassLoading(true);
    try {
      const data = await apiFetch('dorm/exit-passes');
      setExitPasses(Array.isArray(data) ? data : []);
    } catch (err: any) {
      // Students or roles with none will simply get empty/403
      console.error('Failed to load exit passes:', err);
    } finally {
      setExitPassLoading(false);
    }
  };

  const handleConfirmApprove = async () => {
    if (!selectedForm) return;
    setApproving(selectedForm.id as number);
    try {
      await apiFetch(`staff/action/${selectedForm.id}`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'approve',
          note: `${roleLabel} clearance approved.`,
        }),
      });
      message.success(`${roleLabel} clearance approved!`);
      setIsConfirmModalOpen(false);
      loadData();
    } catch (err: any) {
      message.error(err.message || 'Approval failed');
    } finally {
      setApproving(null);
    }
  };

  // ✅ Document verify
  const handleVerifyDocument = async (docId: number) => {
    setDocActionLoading(docId);
    try {
      await apiFetch(`staff/documents/${docId}/action`, {
        method: 'POST',
        body: JSON.stringify({ action: 'verify', note: '' }),
      });
      message.success('Document verified! Student has been notified.');
      loadDocuments();
    } catch (err: any) {
      message.error(err.message || 'Verification failed');
    } finally {
      setDocActionLoading(null);
    }
  };

  const openRejectModal = (doc: any) => {
    setSelectedDoc(doc);
    setRejectNote('');
    setIsRejectModalOpen(true);
  };

  const handleRejectDocument = async () => {
    if (!selectedDoc) return;
    setDocActionLoading(selectedDoc.id);
    try {
      await apiFetch(`staff/documents/${selectedDoc.id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action: 'reject', note: rejectNote.trim() }),
      });
      message.success('Document rejected. Student has been notified.');
      setIsRejectModalOpen(false);
      setSelectedDoc(null);
      setRejectNote('');
      loadDocuments();
    } catch (err: any) {
      message.error(err.message || 'Rejection failed');
    } finally {
      setDocActionLoading(null);
    }
  };

  // ✅ NEW: Property Exit Pass actions
  const openPassModal = (pass: any) => {
    setSelectedPass(pass);
    setPassNote('');
    setIsPassModalOpen(true);
  };

  const handleValidatePass = async (action: 'approve' | 'reject') => {
    if (!selectedPass) return;

    if (action === 'reject' && !passNote.trim()) {
      message.warning('Please provide a rejection reason so the student can fix it.');
      return;
    }

    setValidatingPassId(selectedPass.id);
    try {
      await apiFetch(`dorm/exit-passes/${selectedPass.id}/validate`, {
        method: 'POST',
        body: JSON.stringify({ action, note: passNote }),
      });
      message.success(
        `Property exit pass ${action === 'approve' ? 'approved' : 'rejected'} successfully.`
      );
      setIsPassModalOpen(false);
      setPassNote('');
      setSelectedPass(null);
      loadExitPasses();
    } catch (err: any) {
      message.error(err.message || 'Validation failed');
    } finally {
      setValidatingPassId(null);
    }
  };

  const filtered = forms.filter(f =>
    (f.full_name || '').toLowerCase().includes(search.toLowerCase()) ||
    (f.id_number || '').toLowerCase().includes(search.toLowerCase())
  );

  const columns = [
    { title: 'Student Name', dataIndex: 'full_name', key: 'full_name' },
    { title: 'Student ID', dataIndex: 'id_number', key: 'id_number' },
    { title: 'Department', dataIndex: 'department_name', key: 'department_name' },
    {
      title: 'Status',
      dataIndex: 'overall_status',
      key: 'overall_status',
      render: (st: string) => st === 'rejected'
        ? <Tag color="error">Rejected</Tag>
        : <Tag color="warning">Pending Review</Tag>
    },
    {
      title: 'Action',
      key: 'action',
      render: (_: any, record: ClearanceForm) => {
        if (record.overall_status === 'rejected' || record.overall_status === 'Cleared by Registrar') {
          return <Text type="secondary" style={{ fontSize: 12 }}>Not at your stage</Text>;
        }
        return (
          <Button
            type="primary"
            size="small"
            icon={<CheckOutlined />}
            onClick={() => { setSelectedForm(record); setIsConfirmModalOpen(true); }}
            style={{ background: '#10b981', border: 'none' }}
          >
            Approve Clearance
          </Button>
        );
      }
    }
  ];

  const renderStudentDeclarations = (form: ClearanceForm | null) => {
    if (!form) return null;
    const checks = (form as any)?.pre_clearance_checks || {};
    const myCheckedItems = staffChecklist.filter(item => checks[`item_${item.id}`]);

    if (myCheckedItems.length === 0) {
      return (
        <div style={{ background: '#fffbeb', padding: 16, borderRadius: 10, marginTop: 16, border: '1px solid #fde68a' }}>
          <Text strong style={{ color: '#b45309' }}>⚠️ Student did not make any declarations for this office.</Text>
        </div>
      );
    }

    return (
      <div style={{ background: '#f0fdf4', padding: 16, borderRadius: 10, marginTop: 16, border: '1px solid #bbf7d0' }}>
        <Text strong style={{ display: 'block', marginBottom: 8, color: '#166534' }}>
          📋 Student Declares They Have Completed:
        </Text>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, color: '#15803d' }}>
          {myCheckedItems.map(item => (
            <li key={item.id}>✅ {item.label}</li>
          ))}
        </ul>
      </div>
    );
  };

  const documentColumns = [
    {
      title: 'Document Title',
      dataIndex: 'title',
      key: 'title',
      render: (text: string) => (
        <Space>
          <FilePdfOutlined style={{ color: '#ef4444', fontSize: 18 }} />
          <Text strong>{text}</Text>
        </Space>
      ),
    },
    {
      title: 'Target Office',
      dataIndex: 'target_department',
      key: 'target_department',
      render: (d: string) => (
        <Tag color="purple">{(d || '').replace(/_/g, ' ').toUpperCase()}</Tag>
      ),
    },
    {
      title: 'Uploaded At',
      dataIndex: 'uploaded_at',
      key: 'uploaded_at',
      render: (d: string) => (
        <Text style={{ color: '#64748b', fontSize: 12 }}>
          {d ? new Date(d).toLocaleString() : '---'}
        </Text>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => {
        if (status === 'verified') {
          return <Tag color="success" icon={<CheckCircleOutlined />}>Verified</Tag>;
        }
        if (status === 'rejected') {
          return <Tag color="error" icon={<CloseCircleOutlined />}>Rejected</Tag>;
        }
        return <Tag color="warning" icon={<ClockCircleOutlined />}>Pending Review</Tag>;
      },
    },
    {
      title: 'Note',
      dataIndex: 'note',
      key: 'note',
      render: (note: string) => (
        <Text type="secondary" style={{ fontSize: 12 }}>{note || '—'}</Text>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      render: (_: any, record: any) => (
        <Space size={8}>
          {record.file_url && (
            <Button
              size="small"
              icon={<EyeOutlined />}
              onClick={() => window.open(record.file_url, '_blank')}
              style={{ borderRadius: 6 }}
            >
              Preview
            </Button>
          )}

          {record.status === 'pending' && (
            <>
              <Button
                size="small"
                type="primary"
                icon={<CheckOutlined />}
                loading={docActionLoading === record.id}
                onClick={() => handleVerifyDocument(record.id)}
                style={{ background: '#10b981', border: 'none', borderRadius: 6 }}
              >
                Verify
              </Button>
              <Button
                size="small"
                danger
                icon={<CloseCircleOutlined />}
                disabled={docActionLoading === record.id}
                onClick={() => openRejectModal(record)}
                style={{ borderRadius: 6 }}
              >
                Reject
              </Button>
            </>
          )}
        </Space>
      ),
    },
  ];

  // ✅ NEW: Exit Pass table columns
  const exitPassColumns = [
    {
      title: 'Student',
      key: 'student',
      render: (_: any, r: any) => (
        <div>
          <Text strong>{r.student_name || 'Student'}</Text>
          <div style={{ fontSize: 11, color: '#64748b' }}>ID: {r.student_id_num || '---'}</div>
        </div>
      ),
    },
    {
      title: 'Target Office',
      dataIndex: 'target_department',
      key: 'target_department',
      render: (d: string) => (
        <Tag color="blue">{(d || 'dormitory').replace(/_/g, ' ').toUpperCase()}</Tag>
      ),
    },
    {
      title: 'Items Count',
      key: 'items',
      render: (_: any, r: any) => (
        <Tag color="gold">{r.items?.length ?? 0} Items</Tag>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (st: string) => (
        <Tag color="warning" icon={<ClockCircleOutlined />}>{(st || 'pending').toUpperCase()}</Tag>
      ),
    },
    {
      title: 'Action',
      key: 'action',
      render: (_: any, r: any) => (
        <Button
          type="primary"
          size="small"
          icon={<FileDoneOutlined />}
          onClick={() => openPassModal(r)}
          style={{ background: '#10b981', border: 'none' }}
        >
          Inspect & Validate
        </Button>
      ),
    },
  ];

  return (
    <div style={{ maxWidth: 1150, margin: '0 auto', padding: '32px 16px' }}>
      <Title level={2} style={{ fontWeight: 800 }}>{roleLabel} Clearance Portal</Title>
      <Text type="secondary" style={{ display: 'block', marginBottom: 20 }}>
        Verify student clearance forms, uploaded receipts/documents, property exit passes, and pre-clearance declarations.
      </Text>

      {/* 1. CLEARANCE FORMS TABLE */}
      <Card style={{ borderRadius: 16, marginBottom: 24 }}>
        <Title level={4} style={{ marginTop: 0 }}>Clearance Forms Waiting for Approval</Title>
        <Input
          prefix={<SearchOutlined />}
          placeholder="Search student..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ marginBottom: 16, maxWidth: 400, borderRadius: 10 }}
        />
        <Table
          columns={columns}
          dataSource={filtered}
          rowKey="id"
          loading={loading}
          pagination={{ pageSize: 8 }}
        />
      </Card>

      {/* 2. ✅ NEW: PROPERTY EXIT PASS VALIDATION QUEUE */}
      <Card style={{ borderRadius: 16, marginBottom: 24 }}>
        <Title level={4} style={{ marginTop: 0 }}>Pending Property Exit Passes</Title>
        <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
          Exit passes submitted by students targeting <strong>{roleLabel}</strong>. Physically verify items before approving.
        </Text>
        <Table
          columns={exitPassColumns}
          dataSource={exitPasses}
          rowKey="id"
          loading={exitPassLoading}
          pagination={{ pageSize: 6 }}
          locale={{ emptyText: `No pending exit passes for ${roleLabel}.` }}
        />
      </Card>

      {/* 3. STUDENT DOCUMENT LOCKER QUEUE */}
      <Card style={{ borderRadius: 16, marginBottom: 24 }}>
        <Title level={4} style={{ marginTop: 0 }}>Uploaded Student Documents / Receipts</Title>
        <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
          Documents uploaded by students specifically targeting <strong>{roleLabel}</strong>.
        </Text>
        <Table
          columns={documentColumns}
          dataSource={documents}
          rowKey="id"
          loading={docsLoading}
          pagination={{ pageSize: 6 }}
          locale={{ emptyText: `No documents uploaded for ${roleLabel} yet.` }}
        />
      </Card>

      {/* 4. CHECKLIST MANAGER */}
      <StaffChecklistManager />

      {/* APPROVE CLEARANCE MODAL */}
      <Modal
        title={<Space><CheckCircleOutlined style={{ color: '#10b981' }} /><span>Confirm {roleLabel} Clearance</span></Space>}
        open={isConfirmModalOpen}
        onCancel={() => setIsConfirmModalOpen(false)}
        onOk={handleConfirmApprove}
        okText="Confirm Approval"
        okButtonProps={{ style: { background: '#10b981', border: 'none' }, loading: approving === selectedForm?.id }}
      >
        <Paragraph>Are you sure you want to clear the record for <strong>{selectedForm?.full_name}</strong>?</Paragraph>
        {renderStudentDeclarations(selectedForm)}
      </Modal>

      {/* REJECT DOCUMENT MODAL */}
      <Modal
        title={<Space><CloseCircleOutlined style={{ color: '#ef4444' }} /><span>Reject Uploaded Document</span></Space>}
        open={isRejectModalOpen}
        onCancel={() => {
          setIsRejectModalOpen(false);
          setSelectedDoc(null);
          setRejectNote('');
        }}
        onOk={handleRejectDocument}
        okText="Confirm Rejection"
        okButtonProps={{
          danger: true,
          loading: docActionLoading === selectedDoc?.id,
        }}
      >
        <Paragraph>
          Rejecting document: <strong>{selectedDoc?.title}</strong>
        </Paragraph>
        <Alert
          type="warning"
          showIcon
          title="Student Notification"
          description="The student will receive a notification with your rejection note and can re-upload a corrected file."
          style={{ marginBottom: 12, borderRadius: 8 }}
        />
        <Input.TextArea
          rows={3}
          placeholder="Reason for rejection (e.g. blurry receipt, wrong office, missing signature)"
          value={rejectNote}
          onChange={e => setRejectNote(e.target.value)}
        />
      </Modal>

      {/* ✅ NEW: PROPERTY EXIT PASS VALIDATION MODAL */}
      <Modal
        title={<Space><FileDoneOutlined style={{ color: '#f59e0b' }} /><span>Property Exit Pass Validation</span></Space>}
        open={isPassModalOpen}
        onCancel={() => {
          setIsPassModalOpen(false);
          setPassNote('');
          setSelectedPass(null);
        }}
        footer={null}
        width={620}
      >
        {selectedPass && (
          <div>
            <Paragraph type="secondary">
              Verify that the student is carrying exactly the declared items. Reject with a reason if any item is missing or suspicious.
            </Paragraph>

            <div style={{ marginBottom: 12 }}>
              <Text strong>Student: </Text>{selectedPass.student_name} ({selectedPass.student_id_num})
              <br />
              <Text strong>Target Office: </Text>
              <Tag color="blue">{(selectedPass.target_department || 'dormitory').replace(/_/g, ' ').toUpperCase()}</Tag>
            </div>

            <ul style={{
              background: '#f8fafc',
              padding: '16px 32px',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              maxHeight: 260,
              overflowY: 'auto',
              marginBottom: 16,
            }}>
              {(selectedPass.items || []).map((itm: any, idx: number) => (
                <li key={idx} style={{ marginBottom: 8 }}>
                  <Text strong>{itm.quantity}x</Text> {itm.item} — <Text type="secondary">{itm.description}</Text>
                </li>
              ))}
            </ul>

            <Text strong>
              Validation Note / Rejection Reason{' '}
              <span style={{ color: 'red' }}>* required for rejection</span>:
            </Text>
            <Input.TextArea
              rows={3}
              value={passNote}
              onChange={e => setPassNote(e.target.value)}
              placeholder="e.g. All items verified. OR 'Missing 1x Dell Laptop. Please update list.'"
              style={{ marginTop: 6, borderRadius: 8 }}
            />

            <Space style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}>
              <Button
                danger
                icon={<CloseCircleOutlined />}
                onClick={() => handleValidatePass('reject')}
                loading={validatingPassId === selectedPass?.id}
                style={{ borderRadius: 8, fontWeight: 600 }}
              >
                Reject List
              </Button>
              <Button
                type="primary"
                icon={<CheckCircleOutlined />}
                onClick={() => handleValidatePass('approve')}
                loading={validatingPassId === selectedPass?.id}
                style={{ background: '#10b981', border: 'none', borderRadius: 8, fontWeight: 600 }}
              >
                Validate & Sign Exit Pass
              </Button>
            </Space>
          </div>
        )}
      </Modal>
    </div>
  );
}