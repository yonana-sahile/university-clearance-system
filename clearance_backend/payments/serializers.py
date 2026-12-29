from rest_framework import serializers
from .models import PaymentMethod, PaymentRecord, DueRecord


class PaymentMethodSerializer(serializers.ModelSerializer):
    class Meta:
        model = PaymentMethod
        fields = '__all__'


class PaymentRecordSerializer(serializers.ModelSerializer):
    student_id = serializers.CharField(source='student_number', read_only=True)
    payment_method_name = serializers.SerializerMethodField()
    verified_by_name = serializers.SerializerMethodField()
    receipt_url = serializers.SerializerMethodField()

    class Meta:
        model = PaymentRecord
        fields = '__all__'

    def get_payment_method_name(self, obj):
        return obj.payment_method.name if obj.payment_method else None

    def get_verified_by_name(self, obj):
        return obj.verified_by.full_name() if obj.verified_by else None

    def get_receipt_url(self, obj):
        """Safely build an absolute URL for the receipt image."""
        if not obj.receipt:
            return None
        if not getattr(obj.receipt, 'name', ''):
            return None
        try:
            url = obj.receipt.url
        except Exception:
            return None
        request = self.context.get('request')
        if request:
            return request.build_absolute_uri(url)
        return url


class DueRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = DueRecord
        fields = '__all__'