"""Explicit provenance for user-authorized synthetic demo cause assignments."""
DEMO_CAUSE_MARKER = '[SYNTHETIC-DEMO-CAUSE:v1]'
DEMO_CAUSE_NOTE = (
    'Some application records have randomly assigned cause labels saved in the database. '
    'Medical reporting requires verified death-certificate transcriptions.'
)


def is_demo_cause(message):
    return bool(message and message.startswith(DEMO_CAUSE_MARKER))
