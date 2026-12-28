import React, { useState, useEffect, useMemo } from 'react';
import {
  Card, Table, Tag, Button, Modal, Typography, Space, Row, Col,
  Alert, Select, Input, Upload, message, Popconfirm, Spin
} from 'antd';
import {
  UploadOutlined, FilePdfOutlined, CheckCircleFilled,
  ClockCircleOutlined, DeleteOutlined, EyeOutlined
} from '@ant-design/icons';
import type { UploadFile } from 'antd/es/upload/interface';
import { apiFetch } from '../../utils/api';
import type { User, ClearanceForm } from '../../types';

const { Title, Text, Paragraph } = Typography;

// ✅ Must match backend normalize_role
const normalizeRole = (value: string) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

interface DocumentLockerProps {
  user: User | null;
  form: ClearanceForm | null;
  workflow?: any[];
}

// Fallback ONLY if workflow is completely empty
const FALLBACK_OFFICES = [
  { label: '📚 Main Library', value: 'librarian' },
  { label: '📄 Cost Sharing Office', value: 'cooperationsharing' },
  { label: '🎓 Department Head', value: 'departmenthead' },
  { label: '🏠 Dormitory Proctor', value: 'dormitory' },
  { label: '🍱 Cafeteria Office', value: 'cafeteria' },
  { label: '🛡️ Campus Police', value: 'campuspolice' },
  { label: '🧠 Psychology / Counseling', value: 'psychology' },
  { label: '⚽ Sport Officer', value: 'sport_officer' },
  { label: '📜 DOP Coordinator', value: 'dopcordinator' },
  { label: '🏛️ Student Affairs', value: 'studentaffairs' },
  { label: '🎓 Registrar Office', value: 'registrar' },
];

const ROLE_ICONS: Record<string, string> = {
  librarian: '📚',
  cooperationsharing: '📄',
  departmenthead: '🎓',
  dormitory: '🏠',
  cafeteria: '🍱',
  campuspolice: '🛡️',
  psychology: '🧠',
  sport_officer: '⚽',
  sportmaster: '⚽',
  dopcordinator: '📜',
  studentaffairs: '🏛️',
  registrar: '🎓',
};

export const DocumentLocker: React.FC<DocumentLockerProps> = ({ user, form, workflow }) => {
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedDept, setSelectedDept] = useState('');
  const [docName, setDocName] = useState('');
  const [fileList, setFileList] = useState<UploadFile[]>([]);
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);

  // ✅ Self-fetch fallback if parent didn't pass workflow
  const [localWorkflow, setLocalWorkflow] = useState<any[]>([]);
  useEffect(() => {
    if (!workflow || workflow.length === 0) {
      apiFetch('student/dashboard')
        .then((res) => setLocalWorkflow(res?.workflow || []))
        .catch(() => {});
    }
  }, [workflow]);

  const effectiveWorkflow = workflow && workflow.length > 0 ? workflow : localWorkflow;

  // ✅ Build dynamic offices from active workflow steps
  const officeOptions = useMemo(() => {
    const dynamic = Array.from(
      new Map(
        (effectiveWorkflow || [])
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

    return dynamic.length > 0 ? dynamic : FALLBACK_OFFICES;
  }, [effectiveWorkflow]);

  // Sync selectedDept with dynamic options
  useEffect(() => {
    if (officeOptions.length > 0 && !officeOptions.some((o) => o.value === selectedDept)) {
      setSelectedDept(officeOptions[0].value);
    }
  }, [officeOptions, selectedDept]);

  const loadDocuments = async () => {
    setLoading(true);
    try {
      const data = await apiFetch('student/documents');
      setDocs(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error(err);
      message.error(err.message || 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDocuments();
  }, []);

  const handleUpload = async () => {
    if (!docName.trim()) {
      message.error('Please enter a document title/description.');
      return;
    }
    if (!selectedDept) {
      message.error('Please select target university office.');
      return;
    }

    const fileObj = (fileList?.[0] as any)?.originFileObj || (fileList?.[0] as any);
    if (!fileObj) {
      message.error('Please choose a PDF, PNG, or JPEG file.');
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('title', docName.trim());
      fd.append('target_department', selectedDept);
      fd.append('file', fileObj as File);

      await apiFetch('student/documents', {
        method: 'POST',
        body: fd,
      });

      message.success('Document uploaded to Document Locker!');
      setIsUploadOpen(false);
      setDocName('');
      setFileList([]);
      loadDocuments();
    } catch (err: any) {
      message.error(err.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`student/documents/${id}`, { method: 'DELETE' });
      message.info('Document removed from locker.');
      loadDocuments();
    } catch (err: any) {
      message.error(err.message || 'Failed to delete document');
    }
  };

  const getOfficeLabel = (deptValue: string) => {
    const norm = normalizeRole(deptValue);
    const found = officeOptions.find((o) => o.value === norm);
    return found
      ? found.label
      : `🏢 ${(norm || 'Unknown Office').replace(/_/g, ' ').toUpperCase()}`;
  };

  const columns = [
    {
      title: 'Document Name',
      dataIndex: 'title',
      key: 'title',
      render: (text: string) => (
        <Space>
          <FilePdfOutlined style={{ color: '#ef4444', fontSize: 18 }} />
          <div>
            <Text strong style={{ color: '#0f172a', display: 'block' }}>
              {text}
            </Text>
            <Text style={{ color: '#94a3b8', fontSize: 11 }}>
              Official Student Submission
            </Text>
          </div>
        </Space>
      ),
    },
    {
      title: 'Target Department',
      dataIndex: 'target_department',
      key: 'target_department',
      render: (dept: string) => (
        <Tag color="blue" style={{ borderRadius: 6, fontWeight: 600 }}>
          {getOfficeLabel(dept)}
        </Tag>
      ),
    },
    {
      title: 'Upload Date',
      dataIndex: 'uploaded_at',
      key: 'uploaded_at',
      render: (d: string) => (
        <Text style={{ color: '#64748b', fontSize: 12 }}>
          {d ? new Date(d).toLocaleDateString() : '---'}
        </Text>
      ),
    },
    {
      title: 'Verification Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => {
        if (status === 'verified') {
          return (
            <Tag color="success" icon={<CheckCircleFilled />}>
              Verified
            </Tag>
          );
        }
        if (status === 'rejected') {
          return <Tag color="error">Rejected</Tag>;
        }
        return (
          <Tag color="warning" icon={<ClockCircleOutlined />}>
            Pending Review
          </Tag>
        );
      },
    },
    {
      title: 'Action',
      key: 'action',
      render: (_: any, record: any) => (
        <Space size={8}>
          <Button
            size="small"
            icon={<EyeOutlined />}
            onClick={() => setPreviewDoc(record)}
            style={{ borderRadius: 6 }}
          >
            Preview
          </Button>

          <Popconfirm
            title="Delete this document?"
            onConfirm={() => handleDelete(record.id)}
            disabled={record.status === 'verified'}
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              disabled={record.status === 'verified'}
              style={{ borderRadius: 6 }}
            />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <Card
        style={{
          borderRadius: 20,
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)',
          color: '#ffffff',
          border: 'none',
        }}
        styles={{ body: { padding: 24 } }}
      >
        <Row justify="space-between" align="middle">
          <Col xs={24} md={16}>
            <Title level={4} style={{ color: '#ffffff', margin: 0, fontWeight: 800 }}>
              📁 Official Student Clearance Document Locker
            </Title>
            <Paragraph style={{ color: '#cbd5e1', margin: '6px 0 0 0', fontSize: 13 }}>
              Upload signed cost-sharing forms, lost book receipts, proctor room
              keys return slips, or thesis approval forms directly for
              department officers.
            </Paragraph>
          </Col>
          <Col xs={24} md={8} style={{ textAlign: 'right', marginTop: 12 }}>
            <Button
              type="primary"
              size="large"
              icon={<UploadOutlined />}
              onClick={() => setIsUploadOpen(true)}
              style={{
                borderRadius: 12,
                background: '#2563eb',
                fontWeight: 700,
                border: 'none',
              }}
            >
              Upload Document
            </Button>
          </Col>
        </Row>
      </Card>

      <Card style={{ borderRadius: 20, borderColor: '#e2e8f0' }}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 40 }}>
            <Spin size="large" />
          </div>
        ) : (
          <Table
            dataSource={docs}
            columns={columns}
            rowKey="id"
            pagination={{ pageSize: 6 }}
            locale={{ emptyText: 'No documents uploaded yet.' }}
          />
        )}
      </Card>

      {/* Upload Modal */}
      <Modal
        title="Upload Document to Department Clearance Queue"
        open={isUploadOpen}
        onCancel={() => {
          setIsUploadOpen(false);
          setDocName('');
          setFileList([]);
        }}
        onOk={handleUpload}
        okText="Confirm & Upload"
        confirmLoading={uploading}
        okButtonProps={{ style: { borderRadius: 8, background: '#2563eb' } }}
        cancelButtonProps={{ style: { borderRadius: 8 } }}
      >
        <Space orientation="vertical" style={{ width: '100%', marginTop: 12 }} size={16}>
          <div>
            <Text strong style={{ display: 'block', marginBottom: 6 }}>
              Select Target University Office:
            </Text>
            <Select
              style={{ width: '100%' }}
              value={selectedDept}
              onChange={setSelectedDept}
              placeholder="Choose target office"
              options={officeOptions}
            />
          </div>

          <div>
            <Text strong style={{ display: 'block', marginBottom: 6 }}>
              Document Title / Description:
            </Text>
            <Input
              placeholder="e.g. Cost_Sharing_Agreement_Signed.pdf"
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
            />
          </div>

          <div>
            <Text strong style={{ display: 'block', marginBottom: 6 }}>
              Choose File (PDF, PNG, JPEG):
            </Text>
            <Upload
              beforeUpload={(file) => {
                const isAllowed =
                  file.type === 'application/pdf' ||
                  file.type === 'image/png' ||
                  file.type === 'image/jpeg';
                if (!isAllowed) {
                  message.error('Only PDF, PNG, or JPEG allowed!');
                  return Upload.LIST_IGNORE;
                }
                if (file.size > 10 * 1024 * 1024) {
                  message.error('File must be under 10MB!');
                  return Upload.LIST_IGNORE;
                }
                setFileList([file]);
                return false;
              }}
              fileList={fileList}
              onRemove={() => setFileList([])}
              maxCount={1}
            >
              <Button icon={<UploadOutlined />}>Select File</Button>
            </Upload>
          </div>

          <Alert
            type="info"
            showIcon
            title="Accepted Formats"
            description="PDF, PNG, JPEG up to 10MB. Uploaded files are encrypted and accessible only to authorized Mekdela Amba University department officers."
            style={{ borderRadius: 10 }}
          />
        </Space>
      </Modal>

      {/* Preview Modal */}
      <Modal
        title={`Preview: ${previewDoc?.title || 'Document'}`}
        open={!!previewDoc}
        onCancel={() => setPreviewDoc(null)}
        footer={[
          previewDoc?.file_url && (
            <Button
              key="download"
              type="primary"
              onClick={() => window.open(previewDoc.file_url, '_blank')}
              style={{ borderRadius: 8 }}
            >
              Open / Download File
            </Button>
          ),
          <Button key="close" onClick={() => setPreviewDoc(null)} style={{ borderRadius: 8 }}>
            Close
          </Button>,
        ]}
      >
        {previewDoc && (
          <div style={{ textAlign: 'center', padding: '20px 0' }}>
            <FilePdfOutlined style={{ fontSize: 64, color: '#ef4444', marginBottom: 12 }} />
            <Title level={5}>{previewDoc.title}</Title>
            <Tag color="blue">{getOfficeLabel(previewDoc.target_department)}</Tag>
            <Paragraph style={{ marginTop: 16, color: '#64748b', fontSize: 13 }}>
              Status: <strong>{previewDoc.status}</strong>
              <br />
              Uploaded: {previewDoc.uploaded_at ? new Date(previewDoc.uploaded_at).toLocaleString() : '---'}
            </Paragraph>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default DocumentLocker;