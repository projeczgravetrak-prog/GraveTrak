"""shared / roles implementation."""
from api.shared.permissions import get_role


def get_user_role(user):
    return get_role(user)


def is_mayor(user):
    return get_user_role(user) == 'mayor'


def is_planning(user):
    return get_user_role(user) == 'planning'


def is_admin(user):
    # Compatibility name used by existing workflow code.
    return is_mayor(user)
