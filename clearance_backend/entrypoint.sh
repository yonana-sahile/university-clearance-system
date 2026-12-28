#!/bin/sh
set -e

if [ -n "$DB_HOST" ] && [ "$DB_HOST" != "db" ] || [ -z "$DB_HOST" ]; then
  echo "ℹ️  Remote database detected — skipping local wait."
else
  echo "⏳ Waiting for local database at $DB_HOST:$DB_PORT..."
  while ! nc -z "$DB_HOST" "$DB_PORT" 2>/dev/null; do
    sleep 1
  done
  echo "✅ Database is up."
fi

echo "🛠️  Running migrations..."
python manage.py migrate --noinput

echo "🌱 Seeding data (safe to re-run)..."
python manage.py seed_data || true

echo "🧹 Normalizing roles & re-sequencing workflow steps..."
python manage.py shell -c "
from accounts.models import User, normalize_role
from clearance_app.models import WorkflowStep, ChecklistItem

# 1. Normalize all user roles
for u in User.objects.all():
    nr = normalize_role(u.role)
    if nr and nr != u.role:
        User.objects.filter(pk=u.pk).update(role=nr)

# 2. Normalize workflow roles + fix order 1..N
steps = list(WorkflowStep.objects.order_by('order', 'id'))
for i, s in enumerate(steps, 1):
    nr = normalize_role(s.role_required)
    WorkflowStep.objects.filter(pk=s.pk).update(role_required=nr, order=i)

# 3. Normalize checklist roles
for item in ChecklistItem.objects.all():
    nr = normalize_role(item.role)
    if nr and nr != item.role:
        ChecklistItem.objects.filter(pk=item.pk).update(role=nr)

print('✅ Normalization complete')
" || true

echo "📦 Collecting static files..."
python manage.py collectstatic --noinput || true

echo "🚀 Starting server: $@"
exec "$@"