# SM-FF-TOPUP Admin Panel

This is a starter admin dashboard using Node.js, Express and PostgreSQL.

## Important
- This starter does **not** connect to bKash/Nagad and does not collect payment credentials or PINs.
- Payment verification is manual: check the transaction in the official merchant app/account, then update the order status.
- Do not launch a real-money top-up service without permission from a parent/guardian and any required provider/business authorization.
- The dashboard can only show orders that exist in the PostgreSQL `orders` table. A customer-facing order-creation API/form still needs to be connected.

## 1. Create a PostgreSQL database
Create a PostgreSQL database (for example, Render PostgreSQL). Copy its internal connection string as `DATABASE_URL`.

## 2. Create admin password hash locally
Run:
```bash
npm install
node -e "const b=require('bcryptjs'); b.hash(process.argv[1],12).then(console.log)" "YOUR-STRONG-PASSWORD"
```
Copy the resulting hash. Do not put your plain password in GitHub.

## 3. GitHub
Upload all files in this folder to your repository. Never upload `.env` or real secrets.

## 4. Render Web Service
- Runtime: Node
- Build command: `npm install`
- Start command: `npm start`

In Render > Environment, add:
- `DATABASE_URL` = PostgreSQL connection string
- `ADMIN_USERNAME` = your chosen admin username
- `ADMIN_PASSWORD_HASH` = bcrypt hash from step 2
- `JWT_SECRET` = a long random secret (32+ characters)
- `NODE_ENV` = `production`

Deploy. Open `/admin.html`.

## 5. Current features
- Secure admin login using an HttpOnly cookie, bcrypt password hash and rate-limited login
- Dashboard summary and completed-order revenue
- Order status updates
- Add/edit/deactivate/delete diamond packages
- Customer list derived from order UIDs

## 6. Still needed before real launch
- Customer-facing order form and validated order-creation API
- CSRF/origin protection appropriate to your final domain and deployment
- Audit log, backups, privacy notice and support process
- Proper payment-provider merchant integration if you later qualify for it

The server creates the `packages` and `orders` tables on first start.
