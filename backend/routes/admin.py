# backend/routes/admin.py
from flask import Blueprint, request, jsonify
from decorators import role_required
from models import db, User, Laboratory, Test, Patient, Booking, BookingItem, Report, Payment
from sqlalchemy import func, or_
from datetime import datetime, date
import json

admin_bp = Blueprint('admin', __name__)

# ---------- Helper ----------
def get_date_filter(filter_type):
    """Return (start_date, end_date) for 'today' or None for 'all'."""
    if filter_type == 'today':
        today = date.today()
        return today, today
    return None, None

# ---------- Dashboard Stats ----------
@admin_bp.route('/dashboard', methods=['GET'])
@role_required('ADMIN')
def dashboard():
    filter_type = request.args.get('filter', 'all')
    start_date, end_date = get_date_filter(filter_type)

    patient_query = Patient.query
    booking_query = Booking.query
    payment_query = Payment.query
    report_query = Report.query

    if start_date:
        patient_query = patient_query.filter(func.date(Patient.created_at) == start_date)
        booking_query = booking_query.filter(func.date(Booking.booking_date) == start_date)
        payment_query = payment_query.filter(func.date(Payment.paid_at) == start_date)
        report_query = report_query.filter(func.date(Report.report_date) == start_date)

    total_patients = patient_query.count()
    total_revenue = db.session.query(func.sum(payment_query.subquery().c.amount)).scalar() or 0
    total_completed_tests = report_query.filter(Report.status == 'Uploaded').count()
    total_pending_tests = report_query.filter(Report.status == 'Pending').count()
    total_tests = booking_query.join(BookingItem).count()

    return jsonify({
        'total_patients': total_patients,
        'total_revenue': float(total_revenue),
        'total_completed_tests': total_completed_tests,
        'total_pending_tests': total_pending_tests,
        'total_tests': total_tests,
    }), 200

# ---------- Card Detail Endpoints ----------
@admin_bp.route('/patients', methods=['GET'])
@role_required('ADMIN')
def get_patients():
    filter_type = request.args.get('filter', 'all')
    start_date, _ = get_date_filter(filter_type)
    query = Patient.query
    if start_date:
        query = query.filter(func.date(Patient.created_at) == start_date)
    patients = query.order_by(Patient.created_at.desc()).all()
    return jsonify([p.to_dict() for p in patients]), 200

@admin_bp.route('/revenue', methods=['GET'])
@role_required('ADMIN')
def get_revenue():
    filter_type = request.args.get('filter', 'all')
    start_date, _ = get_date_filter(filter_type)
    query = Payment.query
    if start_date:
        query = query.filter(func.date(Payment.paid_at) == start_date)
    payments = query.order_by(Payment.paid_at.desc()).all()
    return jsonify([p.to_dict() for p in payments]), 200

@admin_bp.route('/completed-tests', methods=['GET'])
@role_required('ADMIN')
def get_completed_tests():
    filter_type = request.args.get('filter', 'all')
    start_date, _ = get_date_filter(filter_type)

    query = db.session.query(
        Report,
        Patient.first_name,
        Patient.last_name,
        Patient.patient_id.label('patient_identifier')
    ).join(BookingItem, Report.booking_item_id == BookingItem.id)\
     .join(Booking, BookingItem.booking_id == Booking.id)\
     .join(Patient, Booking.patient_id == Patient.id)\
     .filter(Report.status == 'Uploaded')

    if start_date:
        query = query.filter(func.date(Report.report_date) == start_date)

    results = query.order_by(Report.report_date.desc()).all()

    response = []
    for report, fname, lname, pat_id in results:
        report_dict = report.to_dict()
        report_dict['patient_name'] = f"{fname} {lname}".strip()
        report_dict['patient_id'] = pat_id
        response.append(report_dict)

    return jsonify(response), 200

@admin_bp.route('/pending-tests', methods=['GET'])
@role_required('ADMIN')
def get_pending_tests():
    filter_type = request.args.get('filter', 'all')
    start_date, _ = get_date_filter(filter_type)

    query = db.session.query(
        Report,
        Patient.first_name,
        Patient.last_name,
        Patient.patient_id.label('patient_identifier')
    ).join(BookingItem, Report.booking_item_id == BookingItem.id)\
     .join(Booking, BookingItem.booking_id == Booking.id)\
     .join(Patient, Booking.patient_id == Patient.id)\
     .filter(Report.status == 'Pending')

    if start_date:
        query = query.filter(func.date(Report.report_date) == start_date)

    results = query.order_by(Report.report_date.desc()).all()

    response = []
    for report, fname, lname, pat_id in results:
        report_dict = report.to_dict()
        report_dict['patient_name'] = f"{fname} {lname}".strip()
        report_dict['patient_id'] = pat_id
        response.append(report_dict)

    return jsonify(response), 200

@admin_bp.route('/total-tests', methods=['GET'])
@role_required('ADMIN')
def get_total_tests():
    filter_type = request.args.get('filter', 'all')
    start_date, _ = get_date_filter(filter_type)
    query = BookingItem.query.join(Booking)
    if start_date:
        query = query.filter(func.date(Booking.booking_date) == start_date)
    items = query.all()
    result = []
    for item in items:
        result.append({
            'id': item.id,
            'test_name': item.test.test_name if item.test else None,
            'rate': float(item.rate) if item.rate else 0,
            'final_price': float(item.final_price) if item.final_price else 0,
            'booking_id': item.booking_id,
            'patient_id': item.booking.patient_id if item.booking else None,
            'booking_date': item.booking.booking_date.isoformat() if item.booking and item.booking.booking_date else None,
        })
    return jsonify(result), 200

# ---------- Test Catalog ----------
@admin_bp.route('/tests', methods=['GET'])
@role_required('ADMIN')
def list_tests():
    tests = Test.query.all()
    return jsonify([t.to_dict() for t in tests]), 200

@admin_bp.route('/tests', methods=['POST'])
@role_required('ADMIN')
def create_test():
    data = request.get_json()
    required = ['test_name', 'rate', 'lab_id']
    if not all(k in data for k in required):
        return jsonify({"message": "Missing required fields"}), 400

    parameters = data.get('parameters', [])
    if not isinstance(parameters, list):
        return jsonify({"message": "Parameters must be a list"}), 400

    test = Test(
        test_name=data['test_name'],
        test_code=data.get('test_code'),
        description=data.get('description'),
        rate=data['rate'],
        lab_id=data['lab_id'],
        parameters=parameters, # Direct assignment
        is_active=data.get('is_active', True)
    )
    db.session.add(test)
    db.session.commit()
    return jsonify(test.to_dict()), 201

@admin_bp.route('/tests/<int:test_id>', methods=['PUT'])
@role_required('ADMIN')
def update_test(test_id):
    test = Test.query.get_or_404(test_id)
    data = request.get_json()
    
    test.test_name = data.get('test_name', test.test_name)
    test.test_code = data.get('test_code', test.test_code)
    test.description = data.get('description', test.description)
    test.rate = data.get('rate', test.rate)
    test.lab_id = data.get('lab_id', test.lab_id)
    
    if 'parameters' in data:
        params = data['parameters']
        if not isinstance(params, list):
            return jsonify({"message": "Parameters must be a list"}), 400
        test.parameters = params
        
    test.is_active = data.get('is_active', test.is_active)
    db.session.commit()
    return jsonify(test.to_dict()), 200

@admin_bp.route('/tests/<int:test_id>', methods=['DELETE'])
@role_required('ADMIN')
def delete_test(test_id):
    test = Test.query.get_or_404(test_id)
    test.is_active = False
    db.session.commit()
    return jsonify({"message": "Test deactivated"}), 200

@admin_bp.route('/tests/<int:test_id>/permanent', methods=['DELETE'])
@role_required('ADMIN')
def permanently_delete_test(test_id):
    test = Test.query.get_or_404(test_id)
    
    # FORCE DELETE: Find all booking items that use this test and delete them first
    linked_items = BookingItem.query.filter_by(test_id=test_id).all()
    for item in linked_items:
        # Also delete any reports attached to these items
        Report.query.filter_by(booking_item_id=item.id).delete()
        db.session.delete(item)
        
    # Now delete the test itself
    db.session.delete(test)
    db.session.commit()
    
    return jsonify({"message": "Test and all linked records permanently deleted"}), 200

# ---------- Laboratory Management ----------
@admin_bp.route('/laboratories', methods=['GET'])
@role_required('ADMIN')
def list_laboratories():
    labs = Laboratory.query.all()
    return jsonify([l.to_dict() for l in labs]), 200

@admin_bp.route('/laboratories', methods=['POST'])
@role_required('ADMIN')
def create_laboratory():
    data = request.get_json()
    if not data.get('lab_name'):
        return jsonify({"message": "Missing lab_name"}), 400
    lab = Laboratory(
        lab_name=data['lab_name'],
        location=data.get('location'),
        technician_name=data.get('technician_name'),
        contact_number=data.get('contact_number'),
        email=data.get('email')
    )
    db.session.add(lab)
    db.session.commit()
    return jsonify(lab.to_dict()), 201

@admin_bp.route('/laboratories/<int:lab_id>', methods=['PUT'])
@role_required('ADMIN')
def update_laboratory(lab_id):
    lab = Laboratory.query.get_or_404(lab_id)
    data = request.get_json()
    lab.lab_name = data.get('lab_name', lab.lab_name)
    lab.location = data.get('location', lab.location)
    lab.technician_name = data.get('technician_name', lab.technician_name)
    lab.contact_number = data.get('contact_number', lab.contact_number)
    lab.email = data.get('email', lab.email)
    db.session.commit()
    return jsonify(lab.to_dict()), 200

@admin_bp.route('/laboratories/<int:lab_id>', methods=['DELETE'])
@role_required('ADMIN')
def delete_laboratory(lab_id):
    lab = Laboratory.query.get_or_404(lab_id)
    if User.query.filter_by(lab_id=lab_id).first():
        return jsonify({"message": "Lab has users assigned, cannot delete"}), 400
    if Test.query.filter_by(lab_id=lab_id).first():
        return jsonify({"message": "Lab has tests, cannot delete"}), 400
    db.session.delete(lab)
    db.session.commit()
    return jsonify({"message": "Lab deleted"}), 200

# ---------- User Management ----------
@admin_bp.route('/users', methods=['GET'])
@role_required('ADMIN')
def list_users():
    users = User.query.all()
    return jsonify([u.to_dict() for u in users]), 200

@admin_bp.route('/users', methods=['POST'])
@role_required('ADMIN')
def create_user():
    data = request.get_json()
    required = ['username', 'email', 'password', 'role']
    if not all(k in data for k in required):
        return jsonify({"message": "Missing required fields"}), 400
    if User.query.filter_by(username=data['username']).first():
        return jsonify({"message": "Username already exists"}), 400
    if User.query.filter_by(email=data['email']).first():
        return jsonify({"message": "Email already exists"}), 400
    user = User(
        username=data['username'],
        email=data['email'],
        role=data['role'],
        lab_id=data.get('lab_id'),
        is_active=data.get('is_active', True)
    )
    user.set_password(data['password'])
    db.session.add(user)
    db.session.commit()
    return jsonify(user.to_dict()), 201

@admin_bp.route('/users/<int:user_id>', methods=['PUT'])
@role_required('ADMIN')
def update_user(user_id):
    user = User.query.get_or_404(user_id)
    data = request.get_json()
    if 'username' in data:
        existing = User.query.filter_by(username=data['username']).first()
        if existing and existing.id != user_id:
            return jsonify({"message": "Username taken"}), 400
        user.username = data['username']
    if 'email' in data:
        existing = User.query.filter_by(email=data['email']).first()
        if existing and existing.id != user_id:
            return jsonify({"message": "Email taken"}), 400
        user.email = data['email']
    if 'role' in data:
        user.role = data['role']
    if 'lab_id' in data:
        user.lab_id = data['lab_id']
    if 'is_active' in data:
        user.is_active = data['is_active']
    if 'password' in data and data['password']:
        user.set_password(data['password'])
    db.session.commit()
    return jsonify(user.to_dict()), 200

@admin_bp.route('/users/<int:user_id>', methods=['DELETE'])
@role_required('ADMIN')
def delete_user(user_id):
    user = User.query.get_or_404(user_id)
    current_user_id = request.user.id if hasattr(request, 'user') else None
    if current_user_id and user.id == current_user_id:
        return jsonify({"message": "Cannot delete your own account"}), 403
    db.session.delete(user)
    db.session.commit()
    return jsonify({"message": "User deleted"}), 200

# ---------- Reports / Patient Search ----------
@admin_bp.route('/patients/search', methods=['GET'])
@role_required('ADMIN')
def search_patients():
    query = request.args.get('q', '').strip()
    if not query:
        return jsonify([])
    patients = Patient.query.filter(
        or_(
            Patient.first_name.ilike(f'%{query}%'),
            Patient.last_name.ilike(f'%{query}%'),
            Patient.patient_id.ilike(f'%{query}%'),
            Patient.mobile.ilike(f'%{query}%')
        )
    ).limit(20).all()
    return jsonify([p.to_dict() for p in patients]), 200

@admin_bp.route('/patients/<int:patient_id>/details', methods=['GET'])
@role_required('ADMIN')
def get_patient_details(patient_id):
    patient = Patient.query.get_or_404(patient_id)
    bookings = Booking.query.filter_by(patient_id=patient_id).order_by(Booking.booking_date.desc()).all()
    result = {
        'patient': patient.to_dict(),
        'bookings': []
    }
    for b in bookings:
        items = BookingItem.query.filter_by(booking_id=b.id).all()
        tests = []
        for item in items:
            report = Report.query.filter_by(booking_item_id=item.id).first()
            tests.append({
                'booking_item_id': item.id,
                'test_name': item.test.test_name if item.test else None,
                'rate': float(item.rate) if item.rate else 0,
                'final_price': float(item.final_price) if item.final_price else 0,
                'status': report.status if report else 'No Report',
                'report_date': report.report_date.isoformat() if report and report.report_date else None,
                'report_id': report.id if report else None,
                'invoice': {
                    'booking_id': b.id,
                    'total_amount': float(b.total_amount) if b.total_amount else 0,
                    'paid_amount': float(b.paid_amount) if b.paid_amount else 0,
                    'balance': float(b.balance) if b.balance else 0,
                    'payment_mode': b.payment_mode,
                    'booking_date': b.booking_date.isoformat() if b.booking_date else None,
                }
            })
        result['bookings'].append({
            'booking_id': b.id,
            'booking_date': b.booking_date.isoformat() if b.booking_date else None,
            'status': b.status,
            'tests': tests
        })
    return jsonify(result), 200

@admin_bp.route('/reports/<int:report_id>', methods=['GET'])
@role_required('ADMIN')
def get_report_details(report_id):
    report = Report.query.get_or_404(report_id)
    return jsonify(report.to_dict()), 200

@admin_bp.route('/payments/patient/<int:patient_id>', methods=['GET'])
@role_required('ADMIN')
def get_patient_payments(patient_id):
    payments = Payment.query.filter_by(patient_id=patient_id).order_by(Payment.paid_at.desc()).all()
    return jsonify([p.to_dict() for p in payments]), 200

# ---------- Invoice ----------
@admin_bp.route('/bookings/<int:booking_id>/invoice', methods=['GET'])
@role_required('ADMIN')
def get_invoice(booking_id):
    booking = Booking.query.get_or_404(booking_id)
    patient = Patient.query.get(booking.patient_id)
    return jsonify({
        'booking': booking.to_dict(),
        'patient': patient.to_dict() if patient else None
    }), 200