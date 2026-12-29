import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Card,
  Button,
  Typography,
  Row,
  Col,
  Space,
  Tag,
  Input,
  Statistic,
  Collapse,
  Alert,
  Spin,
} from 'antd';
import {
  ArrowRightOutlined,
  SearchOutlined,
  ApartmentOutlined,
  QuestionCircleOutlined,
  CaretRightOutlined,
} from '@ant-design/icons';
import { getSession, apiFetch } from '../../utils/api';
import StarryFlag from '../Common/StarryFlag';

const { Title, Text, Paragraph } = Typography;

const normalizeRole = (value: string) =>
  String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s\-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

const ROLE_ICONS: Record<string, string> = {
  departmenthead: '🎓',
  librarian: '📚',
  cafeteria: '🍱',
  dormitory: '🏠',
  psychology: '🧠',
  sportmaster: '⚽',
  sport_officer: '⚽',
  campuspolice: '🛡️',
  cooperationsharing: '📄',
  dopcordinator: '📜',
  studentaffairs: '🤝',
  registrar: '🏛️',
};

const getEthiopianYear = () => {
  const now = new Date();
  const gYear = now.getFullYear();
  const gMonth = now.getMonth();
  const gDay = now.getDate();

  const isNextYearLeap =
    ((gYear + 1) % 4 === 0 && (gYear + 1) % 100 !== 0) ||
    ((gYear + 1) % 400 === 0);
  const newYearDay = isNextYearLeap ? 12 : 11;

  if (gMonth < 8 || (gMonth === 8 && gDay < newYearDay)) {
    return gYear - 8;
  }
  return gYear - 7;
};

export default function WelcomePage() {
  const navigate = useNavigate();
  const user = getSession();

  const [trackInput, setTrackInput] = useState('');
  const [trackResult, setTrackResult] = useState<any | null | 'not_found'>(null);
  const [tracking, setTracking] = useState(false);

  // ✅ Dynamic departments from public/offices
  const [offices, setOffices] = useState<any[]>([]);
  const [officesLoading, setOfficesLoading] = useState(true);

  useEffect(() => {
    apiFetch('public/offices')
      .then((res) => {
        const list = Array.isArray(res) ? res : res?.workflow || [];
        const active = list.filter(
          (s: any) =>
            s &&
            s.is_active !== false &&
            normalizeRole(s.role_required) !== 'student' &&
            normalizeRole(s.role_required) !== 'admin'
        );
        setOffices(active);
      })
      .catch(() => setOffices([]))
      .finally(() => setOfficesLoading(false));
  }, []);

  const handleTrack = async () => {
    if (!trackInput.trim()) return;
    setTracking(true);
    setTrackResult(null);

    try {
      const res = await apiFetch(`public/track?id_number=${encodeURIComponent(trackInput.trim())}`);
      if (res.found) {
        setTrackResult(res);
      } else {
        setTrackResult('not_found');
      }
    } catch (err) {
      setTrackResult('not_found');
    } finally {
      setTracking(false);
    }
  };

  const getPublicStatusTag = (status: string) => {
    if (status === 'Cleared by Registrar') return <Tag color="success">🎉 Fully Cleared</Tag>;
    if (status === 'rejected') return <Tag color="error">Action Required</Tag>;
    if (status === 'requires_payment') return <Tag color="warning">Payment Required</Tag>;
    return <Tag color="processing">In Progress</Tag>;
  };

  return (
    <div
      style={{
        minHeight: 'calc(100vh - 120px)',
        background: 'transparent',
        color: 'var(--text-main)',
        padding: '36px 16px 60px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      {/* ANNOUNCEMENT BANNER */}
      <div
        style={{
          width: '100%',
          maxWidth: 1000,
          background: 'var(--surface-card)',
          backdropFilter: 'blur(8px)',
          border: '1px solid var(--surface-border)',
          borderRadius: 40,
          padding: '10px 24px',
          marginBottom: 28,
          boxShadow: '0 4px 20px rgba(30, 58, 138, 0.05)',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: 'var(--text-main)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Tag color="blue" style={{ borderRadius: 12, fontWeight: 800 }}>
            FDRE MINISTRY OF EDUCATION
          </Tag>
          🌟 እንኳን ወደ መቅደላ አምባ ዩኒቨርሲቲ ኦንላይን ክሊራንስ ሲስተም በደህና መጡ!! 🎓 Official Paperless Clearance Portal
        </div>
      </div>

      {/* MAIN HERO CARD */}
      <Card
        style={{
          width: '100%',
          maxWidth: 1000,
          borderRadius: 28,
          background: 'var(--surface-card)',
          borderColor: 'var(--surface-border)',
          boxShadow:
            '0 20px 45px -10px rgba(15, 23, 42, 0.08), 0 0 1px 1px rgba(15, 23, 42, 0.03)',
          textAlign: 'center',
        }}
        styles={{ body: { padding: '48px 36px' } }}
      >
        {/* DUAL CREST */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 36,
            marginBottom: 20,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <img
              src="/mau_logo.jpg"
              alt="Mekdela Amba University Logo"
              style={{
                width: 104,
                height: 104,
                borderRadius: 22,
                objectFit: 'contain',
                cursor: 'pointer',
                transition: 'transform 0.3s ease',
              }}
              onClick={() => navigate('/intro-slides')}
              onError={(e) => {
                (e.target as HTMLImageElement).src =
                  'https://via.placeholder.com/110x110/1e3a8a/ffffff?text=MAU';
              }}
            />
            <span
              style={{
                marginTop: 6,
                fontSize: 11,
                fontWeight: 700,
                color: 'var(--text-secondary)',
              }}
            >
              University Seal
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <StarryFlag scale={0.46} showText={true} />
          </div>
        </div>

        <div style={{ display: 'inline-block', marginBottom: 12 }}>
          <Tag
            color="gold"
            style={{
              fontSize: 11,
              fontWeight: 800,
              padding: '4px 14px',
              borderRadius: 20,
              letterSpacing: 1.5,
              color: '#92400e',
              background: '#fef3c7',
              borderColor: '#fde047',
            }}
          >
            MEKDELA AMBA UNIVERSITY • EST. {getEthiopianYear()} E.C.
          </Tag>
        </div>

        <Title
          level={1}
          style={{
            color: 'var(--text-main)',
            fontWeight: 900,
            marginBottom: 8,
            fontSize: 36,
            letterSpacing: -0.5,
          }}
        >
          Mekdela Amba University
        </Title>
        <Text style={{ color: '#3b82f6', fontSize: 18, fontWeight: 700 }}>
          Digital Academic Clearance System (UCS)
        </Text>

        <Paragraph
          style={{
            color: 'var(--text-secondary)',
            fontSize: 15,
            maxWidth: 720,
            margin: '20px auto 32px',
            lineHeight: 1.7,
          }}
        >
          Streamlining traditional paper clearance forms into an instant,
          multi-department digital workflow. Real-time approval tracking across
          Department Head, Library, Cafeteria, Dormitory, and Registrar offices
          with QR-verified certificate issuance.
        </Paragraph>

        {/* HERO CTA BUTTONS */}
        <Space size={16} wrap style={{ justifyContent: 'center', marginBottom: 36 }}>
          {user ? (
            <Button
              type="primary"
              size="large"
              icon={<ArrowRightOutlined />}
              onClick={() => {
                const roleRoutes: Record<string, string> = {
                  student: '/student',
                  departmenthead: '/departmenthead',
                  librarian: '/librarian',
                  cafeteria: '/cafeteria',
                  dormitory: '/dormitory',
                  registrar: '/registrar',
                  admin: '/admin',
                };
                navigate(roleRoutes[user.role] || '/student');
              }}
              style={{
                height: 52,
                borderRadius: 14,
                padding: '0 36px',
                background: 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)',
                fontWeight: 700,
                fontSize: 16,
                border: 'none',
                boxShadow: '0 10px 25px rgba(30,58,138,0.25)',
              }}
            >
              Enter {user.role.toUpperCase()} Portal
            </Button>
          ) : (
            <>
              <Button
                type="primary"
                size="large"
                icon={<ArrowRightOutlined />}
                onClick={() => navigate('/login')}
                style={{
                  height: 52,
                  borderRadius: 14,
                  padding: '0 36px',
                  background:
                    'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)',
                  fontWeight: 700,
                  fontSize: 16,
                  border: 'none',
                  boxShadow: '0 10px 25px rgba(30,58,138,0.25)',
                }}
              >
                Sign In to Portal
              </Button>
              <Button
                size="large"
                onClick={() => navigate('/verify-certificate')}
                style={{
                  height: 52,
                  borderRadius: 14,
                  padding: '0 28px',
                  borderColor: '#a7f3d0',
                  color: '#047857',
                  background: '#ecfdf5',
                  fontWeight: 700,
                }}
              >
                🛡️ Verify Certificate
              </Button>
              <Button
                size="large"
                onClick={() => navigate('/intro-slides')}
                style={{
                  height: 52,
                  borderRadius: 14,
                  padding: '0 28px',
                  borderColor: 'var(--surface-border)',
                  color: 'var(--text-main)',
                  background: 'var(--canvas-bg)',
                  fontWeight: 600,
                }}
              >
                Explore Tour
              </Button>
            </>
          )}
        </Space>

        {/* LIVE UNIVERSITY STATISTICS METRICS */}
        <div
          style={{
            background: 'var(--canvas-bg)',
            borderRadius: 20,
            padding: '24px 16px',
            border: '1px solid var(--surface-border)',
            marginBottom: 36,
          }}
        >
          <Row gutter={[16, 16]}>
            <Col xs={12} sm={6}>
              <Statistic
                title={
                  <span style={{ color: 'var(--text-secondary)', fontSize: 12, fontWeight: 700 }}>
                    GRADUATING STUDENTS
                  </span>
                }
                value="5,000+"
                styles={{ content: { color: '#3b82f6', fontWeight: 900, fontSize: 24 } }}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Statistic
                title={
                  <span style={{ color: 'var(--text-secondary)', fontSize: 12, fontWeight: 700 }}>
                    CAMPUS OFFICES
                  </span>
                }
                value={officesLoading ? '—' : offices.length}
                suffix="Integrated"
                styles={{ content: { color: '#10b981', fontWeight: 900, fontSize: 24 } }}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Statistic
                title={
                  <span style={{ color: 'var(--text-secondary)', fontSize: 12, fontWeight: 700 }}>
                    PAPERLESS RATE
                  </span>
                }
                value="99.4%"
                styles={{ content: { color: '#8b5cf6', fontWeight: 900, fontSize: 24 } }}
              />
            </Col>
            <Col xs={12} sm={6}>
              <Statistic
                title={
                  <span style={{ color: 'var(--text-secondary)', fontSize: 12, fontWeight: 700 }}>
                    AVG CLEARANCE SPEED
                  </span>
                }
                value="< 24 Hrs"
                styles={{ content: { color: '#f59e0b', fontWeight: 900, fontSize: 24 } }}
              />
            </Col>
          </Row>
        </div>

        {/* FEATURE CARD 1: PUBLIC INSTANT STATUS TRACKER */}
        <Card
          style={{
            background: 'var(--surface-card)',
            borderRadius: 20,
            border: '1px solid var(--surface-border)',
            boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)',
            marginBottom: 36,
            textAlign: 'left',
          }}
          styles={{ body: { padding: 24 } }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 12,
            }}
          >
            <SearchOutlined style={{ fontSize: 22, color: '#3b82f6' }} />
            <Title level={4} style={{ margin: 0, color: 'var(--text-main)', fontWeight: 800 }}>
              Quick Student Clearance Status Tracker
            </Title>
          </div>
          <Text
            type="secondary"
            style={{ color: 'var(--text-secondary)', fontSize: 13, display: 'block', marginBottom: 16 }}
          >
            Type your Student ID Number (e.g. <strong>MAU1234</strong>) to check your real-time clearance progress without signing in.
          </Text>

          <Space.Compact style={{ width: '100%', marginBottom: 16 }}>
            <Input
              size="large"
              placeholder="Enter Student ID Number (e.g. MAU1234)..."
              value={trackInput}
              onChange={(e) => setTrackInput(e.target.value)}
              onPressEnter={handleTrack}
              style={{
                borderRadius: '12px 0 0 12px',
                background: 'var(--canvas-bg)',
                color: 'var(--text-main)',
                borderColor: 'var(--surface-border)',
              }}
            />
            <Button
              type="primary"
              size="large"
              onClick={handleTrack}
              loading={tracking}
              style={{
                borderRadius: '0 12px 12px 0',
                background: '#1e3a8a',
                fontWeight: 700,
              }}
            >
              Track Now
            </Button>
          </Space.Compact>

          {trackResult && trackResult !== 'not_found' && (
            <div
              style={{
                background: 'var(--canvas-bg)',
                border: '1px solid #86efac',
                borderRadius: 14,
                padding: 16,
                boxShadow: '0 4px 12px rgba(0,0,0,0.05)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 8,
                }}
              >
                <Text strong style={{ color: 'var(--text-main)', fontSize: 16 }}>
                  {trackResult.full_name}
                </Text>
                {getPublicStatusTag(trackResult.status)}
              </div>
              <Text style={{ color: 'var(--text-secondary)', fontSize: 13, display: 'block' }}>
                ID:{' '}
                <strong style={{ color: '#3b82f6' }}>{trackResult.id_number}</strong>{' '}
                | Department: {trackResult.department_name}
              </Text>
              <div style={{ marginTop: 12 }}>
                <Button
                  size="small"
                  type="primary"
                  onClick={() => navigate('/login')}
                  style={{ borderRadius: 8, background: '#1e3a8a' }}
                >
                  Log In to View Full Clearance Details & Certificate →
                </Button>
              </div>
            </div>
          )}

          {trackResult === 'not_found' && (
            <Alert
              type="info"
              showIcon
              message="No Clearance Application Record Found"
              description="No active clearance form matches this ID yet. Please log in to submit your official clearance application form."
              style={{
                borderRadius: 12,
                background: 'var(--canvas-bg)',
                border: '1px solid #bfdbfe',
              }}
            />
          )}
        </Card>

        {/* ✅ FEATURE CARD 2: DYNAMIC WORKFLOW DEPARTMENTS (from public/offices) */}
        <div style={{ textAlign: 'left', marginBottom: 36 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              marginBottom: 16,
            }}
          >
            <ApartmentOutlined style={{ fontSize: 22, color: '#10b981' }} />
            <Title level={4} style={{ margin: 0, color: 'var(--text-main)', fontWeight: 800 }}>
              The {officesLoading ? '...' : offices.length} Integrated University Clearance Departments
            </Title>
          </div>

          {officesLoading ? (
            <div style={{ textAlign: 'center', padding: 40 }}>
              <Spin size="large" />
            </div>
          ) : offices.length === 0 ? (
            <Alert
              type="warning"
              showIcon
              message="No active offices configured yet"
              description="The administrator has not configured any active workflow offices. Please check back later."
              style={{ borderRadius: 12 }}
            />
          ) : (
            <Row gutter={[12, 12]}>
              {offices.map((step, index) => {
                const roleKey = normalizeRole(step.role_required);
                const icon = ROLE_ICONS[roleKey] || '🏢';
                const title = step.name || roleKey.replace(/_/g, ' ').toUpperCase();
                const desc = step.requirements || 'Complete required department clearance approval.';

                return (
                  <Col xs={24} sm={12} md={8} key={step.id || roleKey || index}>
                    <Card
                      size="small"
                      style={{
                        background: 'var(--surface-card)',
                        borderColor: 'var(--surface-border)',
                        borderRadius: 14,
                        height: '100%',
                        boxShadow: '0 2px 8px rgba(0,0,0,0.03)',
                      }}
                      styles={{ body: { padding: 14 } }}
                    >
                      <div style={{ fontSize: 20, marginBottom: 4 }}>{icon}</div>
                      <Text
                        strong
                        style={{
                          color: '#3b82f6',
                          fontSize: 13,
                          display: 'block',
                        }}
                      >
                        {index + 1}. {title}
                      </Text>
                      <Text style={{ color: 'var(--text-secondary)', fontSize: 11 }}>{desc}</Text>
                    </Card>
                  </Col>
                );
              })}
            </Row>
          )}
        </div>

        {/* FAQ SECTION */}
        <div style={{
          textAlign: 'left',
          background: 'var(--surface-card)',
          padding: '32px',
          borderRadius: '24px',
          border: '1px solid var(--surface-border)',
          boxShadow: '0 10px 30px -10px rgba(37, 99, 235, 0.1)'
        }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              marginBottom: 24,
            }}
          >
            <div style={{
              width: 44, height: 44, borderRadius: 12,
              background: '#dbeafe', color: '#1d4ed8',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 22
            }}>
              <QuestionCircleOutlined />
            </div>
            <div>
              <Title level={3} style={{ margin: 0, color: 'var(--text-main)', fontWeight: 900 }}>
                Frequently Asked Questions
              </Title>
              <Text style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
                Quick answers to help you navigate your clearance journey.
              </Text>
            </div>
          </div>

          <Collapse
            ghost
            expandIconPosition="end"
            expandIcon={({ isActive }) => (
              <div style={{
                background: isActive ? '#1e3a8a' : 'var(--canvas-bg)',
                color: isActive ? '#ffffff' : 'var(--text-secondary)',
                borderRadius: '50%', width: 28, height: 28,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.3s ease'
              }}>
                <CaretRightOutlined rotate={isActive ? 90 : 0} style={{ fontSize: 14 }} />
              </div>
            )}
            items={[
              {
                key: '1',
                label: <span style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: 15 }}>📝 How do I apply for digital clearance at Mekdela Amba University?</span>,
                children: (
                  <p style={{ color: 'var(--text-secondary)', margin: '8px 0 16px 0', lineHeight: 1.6, fontSize: 14 }}>
                    Log in to your Student Account, navigate to <strong>'Apply Clearance'</strong>, fill in your department and ID details, and click Submit. Your clearance request will automatically broadcast to all campus offices simultaneously!
                  </p>
                ),
                style: {
                  marginBottom: 16,
                  background: 'var(--canvas-bg)',
                  borderRadius: 16,
                  border: '1px solid var(--surface-border)',
                  padding: '16px 24px',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.03)',
                  transition: 'all 0.3s ease'
                }
              },
              {
                key: '2',
                label: <span style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: 15 }}>💳 How can I pay library or cafeteria fines online?</span>,
                children: (
                  <p style={{ color: 'var(--text-secondary)', margin: '8px 0 16px 0', lineHeight: 1.6, fontSize: 14 }}>
                    Go to the <strong>'Payments'</strong> page in your dashboard, select Telebirr Mobile Money or CBE Birr, send payment to the MAU Official Merchant account, and submit your transaction reference number for instant digital clearance.
                  </p>
                ),
                style: {
                  marginBottom: 16,
                  background: 'var(--canvas-bg)',
                  borderRadius: 16,
                  border: '1px solid var(--surface-border)',
                  padding: '16px 24px',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.03)',
                  transition: 'all 0.3s ease'
                }
              },
              {
                key: '3',
                label: <span style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: 15 }}>🎓 When do I get my official digital clearance certificate?</span>,
                children: (
                  <p style={{ color: 'var(--text-secondary)', margin: '8px 0 16px 0', lineHeight: 1.6, fontSize: 14 }}>
                    Once all preliminary departments approve your record, the University Registrar grants final seal approval. A downloadable PDF certificate complete with QR verification code will immediately generate in your dashboard!
                  </p>
                ),
                style: {
                  marginBottom: 0,
                  background: 'var(--canvas-bg)',
                  borderRadius: 16,
                  border: '1px solid var(--surface-border)',
                  padding: '16px 24px',
                  boxShadow: '0 4px 12px rgba(15, 23, 42, 0.03)',
                  transition: 'all 0.3s ease'
                }
              },
            ]}
          />
        </div>
      </Card>
    </div>
  );
}