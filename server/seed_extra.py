from app.db import SessionLocal
from app.models import Church, Role, User, Event
from datetime import datetime, timedelta, timezone

def seed_data():
    with SessionLocal() as db:
        # Check if we have an admin
        admin = db.query(User).filter(User.username == "admin").first()
        if not admin:
            print("Admin not found. Please create it first.")
            return

        # Seed Churches
        churches = [
            Church(
                official_name="Église de la Rédemption",
                dedupe_key="redemption_port_au_prince",
                department="Ouest",
                commune="Port-au-Prince",
                validation_status="published",
                affiliation_status="affiliated",
                created_by=admin.id
            ),
            Church(
                official_name="Tabernacle de Louange",
                dedupe_key="tabernacle_cap_haitien",
                department="Nord",
                commune="Cap-Haïtien",
                validation_status="draft",
                affiliation_status="pending",
                created_by=admin.id
            ),
            Church(
                official_name="Mission de l'Espoir",
                dedupe_key="espoir_jacmel",
                department="Sud-Est",
                commune="Jacmel",
                validation_status="published",
                affiliation_status="affiliated",
                created_by=admin.id
            )
        ]
        
        for c in churches:
            if not db.query(Church).filter(Church.dedupe_key == c.dedupe_key).first():
                db.add(c)
        
        # Seed Events
        event = Event(
            title="Grande Convention Nationale 2026",
            description="Rassemblement annuel de toutes les églises de la fédération.",
            starts_at=datetime.now(timezone.utc) + timedelta(days=30),
            ends_at=datetime.now(timezone.utc) + timedelta(days=32),
            location="Stade National, Port-au-Prince",
            department="Ouest",
            validation_status="published",
            registration_open=True,
            capacity=5000,
            created_by=admin.id
        )
        if not db.query(Event).filter(Event.title == event.title).first():
            db.add(event)
            
        db.commit()
        print("Data seeded successfully.")

if __name__ == "__main__":
    seed_data()
