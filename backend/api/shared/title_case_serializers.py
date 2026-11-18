"""Normalize only validated, explicitly selected human-readable input fields."""
from rest_framework import serializers
from api.shared.title_case import MODEL_TITLE_CASE_FIELDS, title_case


class TitleCaseInputMixin:
    title_case_fields = {}

    def get_title_case_fields(self):
        return self.title_case_fields

    def run_validation(self, data=serializers.empty):
        # Run existing permissions/business/length validation before formatting.
        attrs = super().run_validation(data)
        if isinstance(attrs, dict):
            for field, kind in self.get_title_case_fields().items():
                if field in attrs:
                    attrs[field] = title_case(attrs[field], kind)
        return attrs


class TitleCaseModelSerializer(TitleCaseInputMixin, serializers.ModelSerializer):
    def get_title_case_fields(self):
        return MODEL_TITLE_CASE_FIELDS.get(self.Meta.model._meta.label, {})
