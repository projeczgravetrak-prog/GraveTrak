"""shared / accounts implementation."""
from django.contrib.auth import authenticate, get_user_model
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import authentication, permissions, status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.response import Response
from api.shared.serializers import RegisterSerializer, UserSerializer, UserUpdateSerializer, AdminUserCreateSerializer
from api.shared.permissions import has_capability
from api.shared.office_audit import private_response

User = get_user_model()


@api_view(['POST'])
@authentication_classes([])
@permission_classes([permissions.AllowAny])
def login_view(request):
    email = request.data.get('email')
    password = request.data.get('password')
    if not isinstance(email, str) or not email.strip() or not isinstance(password, str) or not password:
        return Response({'detail': 'Email and password are required.'}, status=status.HTTP_400_BAD_REQUEST)

    user = authenticate(username=email.strip(), password=password)
    if not user:
        return Response({'detail': 'Invalid credentials.'}, status=status.HTTP_401_UNAUTHORIZED)

    with transaction.atomic():
        # Update only the password state we authenticated. Taking the write
        # lock here also serializes token issuance with a concurrent reset.
        user.last_login = timezone.now()
        updated = User.objects.filter(pk=user.pk, is_active=True, password=user.password).update(last_login=user.last_login)
        if not updated:
            return Response({'detail': 'Invalid credentials.'}, status=status.HTTP_401_UNAUTHORIZED)
        token, _ = Token.objects.get_or_create(user=user)
    serializer = UserSerializer(user)
    return private_response(Response({'token': token.key, 'user': serializer.data}))


@api_view(['POST'])
@authentication_classes([])
@permission_classes([permissions.AllowAny])
def register_view(request):
    serializer = RegisterSerializer(data=request.data)
    if serializer.is_valid():
        user = serializer.save()
        token = Token.objects.create(user=user)
        return private_response(Response({'token': token.key, 'user': UserSerializer(user).data}, status=status.HTTP_201_CREATED))
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)


@api_view(['GET', 'PATCH'])
@authentication_classes([authentication.TokenAuthentication])
@permission_classes([permissions.IsAuthenticated])
def profile_view(request):
    if request.method == 'PATCH':
        from api.shared.account_settings import update_own_profile
        return private_response(update_own_profile(request))
    serializer = UserSerializer(request.user)
    return private_response(Response(serializer.data))


@api_view(['POST'])
@authentication_classes([authentication.TokenAuthentication])
@permission_classes([permissions.IsAuthenticated])
def logout_view(request):
    Token.objects.filter(user=request.user).delete()
    return Response({'detail': 'Logged out.'}, status=status.HTTP_200_OK)


@api_view(['GET', 'POST'])
@authentication_classes([authentication.TokenAuthentication])
@permission_classes([permissions.IsAuthenticated])
def user_list_view(request):
    if not has_capability(request.user, 'manage_users'):
        return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
    if request.method == 'POST':
        if request.data.get('role', 'user') != 'user' and not has_capability(request.user, 'assign_roles'):
            return Response({'detail': 'You do not have permission to assign roles.'}, status=status.HTTP_403_FORBIDDEN)
        if request.data.get('permissions') and not has_capability(request.user, 'manage_permissions'):
            return Response({'detail': 'You do not have permission to manage user permissions.'}, status=status.HTTP_403_FORBIDDEN)
        serializer = AdminUserCreateSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        try:
            user = serializer.save()
        except IntegrityError:
            return Response({'email': ['A user with this email already exists.']}, status=status.HTTP_400_BAD_REQUEST)
        return private_response(Response(UserSerializer(user).data, status=status.HTTP_201_CREATED))
    queryset = User.objects.select_related('profile').all().order_by('id')
    serializer = UserSerializer(queryset, many=True)
    return private_response(Response(serializer.data))


@api_view(['PATCH'])
@authentication_classes([authentication.TokenAuthentication])
@permission_classes([permissions.IsAuthenticated])
def user_detail_view(request, pk):
    if not has_capability(request.user, 'manage_users'):
        return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)
    if 'role' in request.data and not has_capability(request.user, 'assign_roles'):
        return Response({'detail': 'You do not have permission to assign roles.'}, status=status.HTTP_403_FORBIDDEN)
    if 'permissions' in request.data and not has_capability(request.user, 'manage_permissions'):
        return Response({'detail': 'You do not have permission to manage user permissions.'}, status=status.HTTP_403_FORBIDDEN)

    try:
        user = User.objects.select_related('profile').get(pk=pk)
    except User.DoesNotExist:
        return Response({'detail': 'User not found.'}, status=status.HTTP_404_NOT_FOUND)

    serializer = UserUpdateSerializer(user, data=request.data, partial=True, context={'request': request})
    serializer.is_valid(raise_exception=True)
    try:
        serializer.save()
    except IntegrityError:
        return Response({'email': ['A user with this email already exists.']}, status=status.HTTP_400_BAD_REQUEST)
    return private_response(Response(UserSerializer(user).data))
