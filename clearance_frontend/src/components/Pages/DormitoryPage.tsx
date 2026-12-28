import React, { useState, useEffect } from 'react';
import {
  Card, Table, Tag, Button, Input, Modal, Typography, Space, Row, Col, Select, Checkbox, message, Tabs
} from 'antd';
import {
  CheckOutlined,
  SearchOutlined,
  ToolOutlined,
  WarningOutlined,
  FileDoneOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import { apiFetch } from '../../utils/api';
import type { ClearanceForm, Building, PropertyExitPass } from '../../types';
import StaffPaymentVerification from '../Payments/StaffPaymentVerification';
import StaffChecklistManager from '../Staff/StaffChecklistManager';

const { Title, Text, Paragraph } = Typography;

export default function DormitoryPage() {
  const [forms, setForms] = useState<ClearanceForm[]>([]);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [selectedBuilding, setSelectedBuilding] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [approving, setApproving] = useState<number | null>(null);
  const [validatingPassId, setValidatingPassId] = useState<number | null>(null);

  // ✅ Dynamic checklist items for this staff member
  const [staffChecklist, setStaffChecklist] = useState<any[]>([]);

  // ✅ Property Exit Pass state
  const [exitPasses, setExitPasses] = useState<PropertyExitPass[]>([]);
  const [selectedPass, setSelectedPass] = useState<PropertyExitPass | null>(null);
  const [isPassModalOpen, setIsPassModalOpen] = useState(false);
  const [passNote, setPassNote] = useState('');

  const [isInspectModalOpen, setIsInspectModalOpen] = useState(false);
  const [inspectForm, setInspectForm] = useState<ClearanceForm | null>(null);
  const [damageItems, setDamageItems] = useState<string[]>([]);
  const [damageFine, setDamageFine] = useState(1500);

  useEffect(() => {
    loadData();
    loadStaffChecklist();
    loadExitPasses();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [formsData, buildingsData] = await Promise.all([
        apiFetch('forms'),
        apiFetch('buildings').catch(() => ({ buildings: [] })),
      ]);
      setForms(Array.isArray(formsData) ? formsData : []);
      const bList = buildingsData?.buildings || [];
      setBuildings(Array.isArray(bList) ? bList : []);
    } catch (err: any) {
      message.error(err.message || 'Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  const loadStaffChecklist = async () => {
    try {
      const data = await apiFetch('staff/checklist');
      setStaffChecklist(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load checklist', err);
    }
  };

  const loadExitPasses = async () => {
    try {
      const data = await apiFetch('dorm/exit-passes');
      setExitPasses(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load exit passes', err);
    }
  };

  const handleApproveDorm = async (record: ClearanceForm) => {
    setApproving(record.id as number);
    try {
      await apiFetch(`staff/action/${record.id}`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'approve',
          note: 'Room inspected. Key returned successfully. Zero room property damage.',
        }),
      });
      message.success(`Dormitory clearance approved for ${record.full_name}!`);
      loadData();
    } catch (err: any) {
      message.error(err.message || 'Approval failed');
    } finally {
      setApproving(null);
    }
  };

  const handleIssueDamageFine = async () => {
    if (!inspectForm) return;

    if (damageItems.length === 0) {
      message.warning('Please select at least one damaged item.');
      return;
    }

    setApproving(inspectForm.id as number);
    try {
      const noteText = `Dormitory Inspection Failed. Damaged/Missing Items: ${damageItems.join(', ')}. Total Fine: ${damageFine} ETB. Please clear your dues at the finance office and resubmit.`;

      await apiFetch(`staff/action/${inspectForm.id}`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'reject',
          note: noteText,
        }),
      });

      message.success(`Damage fine of ${damageFine} ETB issued to ${inspectForm.full_name}. Form rejected for resubmission.`);
      setIsInspectModalOpen(false);
      setDamageItems([]);
      setDamageFine(1500);
      loadData();
    } catch (err: any) {
      message.error(err.message || 'Failed to issue fine');
    } finally {
      setApproving(null);
    }
  };

  // ✅ Validate Property Exit Pass — reject now requires a reason
  const handleValidatePass = async (action: 'approve' | 'reject') => {
    if (!selectedPass) return;

    if (action === 'reject' && !passNote.trim()) {
      message.warning('You must provide a reason for rejection so the student can fix it.');
      return;
    }

    setValidatingPassId(selectedPass.id);
    try {
      await apiFetch(`dorm/exit-passes/${selectedPass.id}/validate`, {
        method: 'POST',
        body: JSON.stringify({ action, note: passNote }),
      });
      message.success(
        `Property pass ${action === 'approve' ? 'approved' : 'rejected'} successfully.`
      );
      setIsPassModalOpen(false);
      setPassNote('');
      loadExitPasses();
    } catch (err: any) {
      message.error(err.message || 'Validation failed');
    } finally {
      setValidatingPassId(null);
    }
  };

  const openPassModal = (pass: PropertyExitPass) => {
    setSelectedPass(pass);
    setPassNote('');
    setIsPassModalOpen(true);
  };

  const filtered = forms.filter(f => {
    const matchesSearch =
      (f.full_name || '').toLowerCase().includes(search.toLowerCase()) ||
      (f.id_number || '').toLowerCase().includes(search.toLowerCase());
    const matchesBuilding = !selectedBuilding || f.building?.id === selectedBuilding;
    return matchesSearch && matchesBuilding;
  });

  const columns = [
    {
      title: 'Student ID / Name',
      key: 'student',
      render: (_: any, record: ClearanceForm) => (
        <div>
          <Text strong>{record.full_name}</Text>
          <div style={{ fontSize: 11, color: '#64748b' }}>ID: {record.id_number}</div>
        </div>
      )
    },
    {
      title: 'Assigned Dorm Block',
      key: 'building',
      render: (_: any, record: ClearanceForm) => (
        <Tag color="blue">{record.building?.name || 'Block A (Male)'}</Tag>
      )
    },
    {
      title: 'Dorm Clearance',
      dataIndex: 'overall_status',
      key: 'overall_status',
      render: (st: string) => {
        if (st === 'rejected') return <Tag color="error">Rejected / Resubmit</Tag>;
        if (st === 'requires_payment') return <Tag color="warning">Pending Payment</Tag>;
        return <Tag color="processing">Ready for Inspection</Tag>;
      }
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_: any, record: ClearanceForm) => {
        if (record.overall_status === 'rejected' || record.overall_status === 'Cleared by Registrar') {
          return <Text type="secondary" style={{ fontSize: 12 }}>Not at your stage</Text>;
        }

        return (
          <Space>
            <Button
              type="primary"
              size="small"
              icon={<CheckOutlined />}
              loading={approving === record.id}
              onClick={() => handleApproveDorm(record)}
              style={{ background: '#10b981', border: 'none' }}
            >
              Clear Room (No Damage)
            </Button>
            <Button
              danger
              size="small"
              icon={<ToolOutlined />}
              onClick={() => {
                setInspectForm(record);
                setDamageItems([]);
                setDamageFine(1500);
                setIsInspectModalOpen(true);
              }}
            >
              Inspect Damage
            </Button>
          </Space>
        );
      }
    }
  ];

  const renderStudentDeclarations = (form: ClearanceForm | null) => {
    if (!form) return null;
    const checks = (form as any)?.pre_clearance_checks || {};

    const myCheckedItems = staffChecklist.filter(item => checks[`item_${item.id}`]);
    const legacyChecked = Object.keys(checks).filter(k => k.startsWith('dorm_') && checks[k]);

    if (myCheckedItems.length === 0 && legacyChecked.length === 0) return null;

    return (
      <div style={{ background: '#f8fafc', padding: 12, borderRadius: 8, marginBottom: 16, border: '1px solid #e2e8f0' }}>
        <Text strong style={{ fontSize: 13, color: '#1e3a8a', display: 'block', marginBottom: 4 }}>
          Student Declares:
        </Text>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 12, color: '#475569' }}>
          {myCheckedItems.map(item => (
            <li key={item.id}>✅ {item.label}</li>
          ))}
          {legacyChecked.map(key => (
            <li key={key}>✅ {key.replace('dorm_', '').replace(/_/g, ' ').toUpperCase()}</li>
          ))}
        </ul>
      </div>
    );
  };

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '32px 16px' }}>
      <div style={{ marginBottom: 24 }}>
        <Title level={2} style={{ margin: 0, fontWeight: 800 }}>Dormitory Room Inspection & Clearance</Title>
        <Text type="secondary">
          Inspect residence room items, keys, furniture condition, and manage room damage dues
        </Text>
      </div>

      <Row gutter={16} style={{ marginBottom: 16 }}>
        <Col xs={24} sm={12}>
          <Input
            prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
            placeholder="Search student..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ borderRadius: 10 }}
          />
        </Col>
        <Col xs={24} sm={12}>
          <Select
            placeholder="Filter by Dormitory Block"
            allowClear
            onChange={val => setSelectedBuilding(val)}
            options={buildings.map(b => ({ label: b.name, value: b.id }))}
            style={{ width: '100%' }}
          />
        </Col>
      </Row>

      <Tabs
        type="card"
        items={[
          {
            key: 'clearance',
            label: '🏠 Room Clearance Queue',
            children: (
              <Card style={{ borderRadius: 16 }}>
                <Table
                  columns={columns}
                  dataSource={filtered}
                  rowKey="id"
                  loading={loading}
                  pagination={{ pageSize: 8 }}
                  locale={{ emptyText: 'No students pending dormitory clearance at this time.' }}
                />
              </Card>
            )
          },
          {
            key: 'exitpasses',
            label: '🚪 Property Exit Validations',
            children: (
              <Card style={{ borderRadius: 16 }}>
                <Table
                  dataSource={exitPasses}
                  rowKey="id"
                  pagination={{ pageSize: 8 }}
                  locale={{ emptyText: 'No pending property validations.' }}
                  columns={[
                    {
                      title: 'Student',
                      key: 'student',
                      render: (_: any, r: any) => (
                        <Text strong>{r.student_name} ({r.student_id_num})</Text>
                      )
                    },
                    {
                      title: 'Target Office',
                      dataIndex: 'target_department',
                      key: 'target_department',
                      render: (d: string) => (
                        <Tag color="blue">{(d || 'dormitory').replace(/_/g, ' ').toUpperCase()}</Tag>
                      )
                    },
                    {
                      title: 'Items Count',
                      key: 'items',
                      render: (_: any, r: any) => (
                        <Tag color="gold">{r.items?.length ?? 0} Items</Tag>
                      )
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
                      )
                    }
                  ]}
                />
              </Card>
            )
          },
          {
            key: 'payments',
            label: '💳 Verify Room Damage Payments',
            children: <StaffPaymentVerification />
          }
        ]}
      />

      {/* ROOM INSPECTION MODAL */}
      <Modal
        title={
          <Space>
            <WarningOutlined style={{ color: '#ef4444' }} />
            <span>Room Inspection: {inspectForm?.full_name}</span>
          </Space>
        }
        open={isInspectModalOpen}
        onCancel={() => setIsInspectModalOpen(false)}
        onOk={handleIssueDamageFine}
        okText="Issue Fine & Reject Form"
        okButtonProps={{ danger: true, loading: approving === inspectForm?.id }}
      >
        <Paragraph type="secondary">
          Check any damaged or missing room items. Submitting this will reject the student's clearance and require them to pay the fine before resubmitting.
        </Paragraph>

        {renderStudentDeclarations(inspectForm)}

        <Checkbox.Group
          onChange={(checked) => setDamageItems(checked as string[])}
          value={damageItems}
          style={{ width: '100%' }}
        >
          <Row gutter={[8, 12]}>
            <Col span={12}><Checkbox value="Room Key">🔑 Room Key Not Returned</Checkbox></Col>
            <Col span={12}><Checkbox value="Door Lock">🚪 Door / Lock Broken</Checkbox></Col>
            <Col span={12}><Checkbox value="Bed Frame">🛏️ Bed Frame Broken</Checkbox></Col>
            <Col span={12}><Checkbox value="Mattress">🛌 Mattress Damaged/Lost</Checkbox></Col>
            <Col span={12}><Checkbox value="Study Desk">🪑 Study Desk Damaged</Checkbox></Col>
            <Col span={12}><Checkbox value="Locker">🗄️ Locker / Cupboard Broken</Checkbox></Col>
            <Col span={12}><Checkbox value="Window Glass">🪟 Window Glass Broken</Checkbox></Col>
            <Col span={12}><Checkbox value="Plumbing Fixture">🚿 Plumbing / Tap Broken</Checkbox></Col>
          </Row>
        </Checkbox.Group>

        <div style={{ marginTop: 24 }}>
          <Text strong>Calculated Fine Amount (ETB):</Text>
          <Input
            type="number"
            value={damageFine}
            onChange={e => setDamageFine(Number(e.target.value))}
            style={{ marginTop: 6, borderRadius: 8, fontSize: 18, fontWeight: 700, color: '#dc2626' }}
            prefix="ETB"
          />
        </div>
      </Modal>

      {/* ✅ PROPERTY VALIDATION MODAL */}
      <Modal
        title={`Property Validation: ${selectedPass?.student_name}`}
        open={isPassModalOpen}
        onCancel={() => {
          setIsPassModalOpen(false);
          setPassNote('');
        }}
        footer={null}
        width={600}
      >
        <Paragraph type="secondary">
          Physically verify the student has these exact items. If items are missing or suspicious, reject with a reason.
        </Paragraph>

        {/* ✅ NEW: show target office inside modal too */}
        <div style={{ marginBottom: 12 }}>
          <Text strong>Target Office: </Text>
          <Tag color="blue">
            {(selectedPass?.target_department || 'dormitory').replace(/_/g, ' ').toUpperCase()}
          </Tag>
        </div>

        <ul style={{
          background: '#f8fafc',
          padding: '16px 32px',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          maxHeight: 300,
          overflowY: 'auto'
        }}>
          {selectedPass?.items?.map((itm: any, idx: number) => (
            <li key={idx} style={{ marginBottom: 8 }}>
              <Text strong>{itm.quantity}x</Text> {itm.item} - <Text type="secondary">{itm.description}</Text>
            </li>
          ))}
        </ul>

        <div style={{ marginTop: 16 }}>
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
        </div>

        <Space style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 24 }}>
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
      </Modal>

      {/* STAFF CHECKLIST MANAGER */}
      <StaffChecklistManager />
    </div>
  );
}