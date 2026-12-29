from rest_framework import serializers
from django.utils.timesince import timesince
from .models import (
    ClearanceForm, Dispute, Appointment, WorkflowStep,
    ClearanceApproval, ChecklistItem, PropertyExitPass,
    Notification, StudentDocument  # ✅ NEW
)
from accounts.models import normalize_role  # ✅ ADD THIS


class WorkflowStepSerializer(serializers.ModelSerializer):
    class Meta:
        model = WorkflowStep
        fields = '__all__'

    def validate_role_required(self, value):
        return normalize_role(value)

    def validate_name(self, value):
        return (value or '').strip()

    def validate_order(self, value):
        try:
            v = int(value)
        except (TypeError, ValueError):
            raise serializers.ValidationError('Order must be a positive integer.')
        if v < 1:
            raise serializers.ValidationError('Order must be at least 1.')
        return v


class ClearanceApprovalSerializer(serializers.ModelSerializer):
    approved_by_name = serializers.SerializerMethodField()
    step_name = serializers.CharField(source='step.name', read_only=True)
    step_order = serializers.IntegerField(source='step.order', read_only=True)

    class Meta:
        model = ClearanceApproval
        fields = '__all__'

    def get_approved_by_name(self, obj):
        try:
            return obj.approved_by.full_name() if obj.approved_by else None
        except Exception:
            return None


class ClearanceFormSerializer(serializers.ModelSerializer):
    student_id = serializers.IntegerField(source='student.id', read_only=True)
    building = serializers.SerializerMethodField()

    current_step = WorkflowStepSerializer(read_only=True)
    approvals = ClearanceApprovalSerializer(many=True, read_only=True)

    class Meta:
        model = ClearanceForm
        fields = '__all__'

    def get_building(self, obj):
        if not obj.building:
            return None
        return {
            'id': obj.building.id,
            'name': obj.building.name,
            'code': obj.building.code,
        }


class DisputeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Dispute
        fields = '__all__'
        read_only_fields = [
            'student', 'ref', 'status', 'resolution_note',
            'reviewed_by', 'created_at', 'updated_at',
        ]


class AppointmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Appointment
        fields = '__all__'
        read_only_fields = ['student', 'ref', 'token_number', 'created_at']


class ChecklistItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = ChecklistItem
        fields = '__all__'

    def validate_role(self, value):
        return normalize_role(value)

    def validate_label(self, value):
        return (value or '').strip()

    def validate_order(self, value):
        try:
            v = int(value)
        except (TypeError, ValueError):
            raise serializers.ValidationError('Order must be a positive integer.')
        if v < 1:
            raise serializers.ValidationError('Order must be at least 1.')
        return v


class PropertyExitPassSerializer(serializers.ModelSerializer):
    student_name = serializers.SerializerMethodField()
    student_id_num = serializers.SerializerMethodField()
    approved_by_name = serializers.SerializerMethodField()

    class Meta:
        model = PropertyExitPass
        fields = '__all__'

    def get_student_name(self, obj):
        try:
            return obj.student.full_name() if obj.student else None
        except Exception:
            return None

    def get_student_id_num(self, obj):
        try:
            return obj.student.id_number if obj.student else None
        except Exception:
            return None

    def get_approved_by_name(self, obj):
        try:
            return obj.approved_by.full_name() if obj.approved_by else None
        except Exception:
            return None

    # ✅ NEW: Normalize dynamic target department (e.g. "Sport Officer" -> "sport_officer")
    def validate_target_department(self, value):
        v = normalize_role(value or 'dormitory')
        return v or 'dormitory'


class NotificationSerializer(serializers.ModelSerializer):
    time = serializers.SerializerMethodField()
    read = serializers.BooleanField(source='is_read')

    class Meta:
        model = Notification
        fields = ['id', 'title', 'message', 'type', 'time', 'read']

    def get_time(self, obj):
        return f"{timesince(obj.created_at)} ago"


# ✅ STUDENT DOCUMENT LOCKER SERIALIZER
class StudentDocumentSerializer(serializers.ModelSerializer):
    """
    Serializer for StudentDocument. Exposes a computed `file_url` field
    (absolute URI when the request is available in context, otherwise
    the relative MEDIA_URL path) so the frontend preview/download modal
    can open the file directly.

    `student` is read-only — views always set it from request.user so a
    student cannot upload on behalf of another user.
    """
    file_url = serializers.SerializerMethodField()

    class Meta:
        model = StudentDocument
        fields = [
            'id', 'student', 'title', 'target_department',
            'file', 'file_url', 'status', 'note', 'uploaded_at',
        ]
        read_only_fields = ['student', 'status', 'note', 'uploaded_at']

    def get_file_url(self, obj):
        """
        Safely build the file URL.
        FieldFile has no __bool__, so we check obj.file.name directly
        and wrap obj.file.url in try/except to avoid 500 on empty/corrupt rows.
        """
        if not obj.file:
            return None
        if not getattr(obj.file, 'name', ''):
            return None

        try:
            url = obj.file.url
        except Exception:
            return None

        request = self.context.get('request')
        if request:
            return request.build_absolute_uri(url)
        return url

    def validate_title(self, value):
        v = (value or '').strip()
        if not v:
            raise serializers.ValidationError('Title is required.')
        if len(v) > 200:
            raise serializers.ValidationError('Title must be 200 characters or fewer.')
        return v

    def validate_target_department(self, value):
        v = normalize_role(value)
        if not v:
            raise serializers.ValidationError('Target department is required.')
        return v