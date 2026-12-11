import unittest

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from database import Base
from models.user import User
from routers.auth import login, logout
from schemas.user import UserLogin
from security import get_current_user, hash_password


class TestSingleSessionAuth(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
        Base.metadata.create_all(bind=self.engine)
        SessionLocalTest = sessionmaker(autocommit=False, autoflush=False, bind=self.engine)
        self.db = SessionLocalTest()

        self.user = User(
            pseudo="julie_test",
            email="julie@test.local",
            password_hash=hash_password("Secret123!"),
            role="player",
            banned_flag=False,
        )
        self.db.add(self.user)
        self.db.commit()
        self.db.refresh(self.user)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_second_login_invalidates_first_token_and_logout_revokes_active(self):
        res1 = login(UserLogin(pseudo="julie_test", password="Secret123!"), db=self.db)
        creds1 = HTTPAuthorizationCredentials(scheme="Bearer", credentials=res1.access_token)
        self.assertEqual(get_current_user(credentials=creds1, db=self.db).user_id, self.user.user_id)

        res2 = login(UserLogin(pseudo="julie_test", password="Secret123!"), db=self.db)
        creds2 = HTTPAuthorizationCredentials(scheme="Bearer", credentials=res2.access_token)
        self.assertEqual(get_current_user(credentials=creds2, db=self.db).user_id, self.user.user_id)

        with self.assertRaises(HTTPException) as ctx1:
            get_current_user(credentials=creds1, db=self.db)
        self.assertEqual(ctx1.exception.status_code, 401)
        self.assertIn("autre machine", ctx1.exception.detail)

        logout(db=self.db, current_user=self.user)
        with self.assertRaises(HTTPException) as ctx2:
            get_current_user(credentials=creds2, db=self.db)
        self.assertEqual(ctx2.exception.status_code, 401)


if __name__ == "__main__":
    unittest.main()
