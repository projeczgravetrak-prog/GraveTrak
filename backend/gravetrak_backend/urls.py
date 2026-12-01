from django.contrib import admin
from django.urls import include, path
from django.db import connection
from django.http import JsonResponse


def health(request):
    try:
        with connection.cursor() as cursor:
            cursor.execute('SELECT 1')
            cursor.fetchone()
    except Exception:
        return JsonResponse({'status': 'unavailable'}, status=503)
    return JsonResponse({'status': 'ok'})

urlpatterns = [
    path('healthz/', health),
    path('admin/', admin.site.urls),
    path('api/', include('api.urls')),
]

# Uploaded burial documents are served through the authenticated API.
