# Bus Ticket Booking System

Ứng dụng web đặt vé xe khách liên tỉnh - SSR với **Node.js + Express 5 + Handlebars + PostgreSQL (Knex)**.
Mô tả nghiệp vụ và phân công: [Bus-Ticket-Booking-System.md](Bus-Ticket-Booking-System.md).
Quy ước làm việc nhóm: **[CONTRIBUTING.md](CONTRIBUTING.md)** (bắt buộc đọc trước khi code).

## Công nghệ

| Hạng mục       | Công nghệ                                                 |
| -------------- | --------------------------------------------------------- |
| Runtime / Web  | Node.js ≥ 22.23.5, Express 5                              |
| View (SSR)     | express-handlebars (layout + partial + helper `section`)  |
| CSDL           | PostgreSQL 17, Knex (query builder, migration, seed)      |
| Session        | express-session lưu trong PostgreSQL (connect-pg-simple)  |
| Bảo mật nền    | helmet (HTTP headers/CSP), csrf-sync, express-rate-limit  |
| Upload / Email | multer, nodemailer (dev dùng Mailpit)                     |
| Tài liệu API   | swagger-jsdoc + swagger-ui-express tại `/api-docs`        |
| Giao diện      | Bootstrap 5 (ứng dụng chính), Tailwind CSS 4 (trang tĩnh) |
| Gợi ý khi gõ   | Algolia Autocomplete (MIT, không cần tài khoản Algolia)   |
| Công cụ        | nodemon, ESLint, Prettier, Docker Compose                 |

## Chạy bằng Docker (demo trên máy bất kỳ)

Yêu cầu Docker Engine có Compose v2 hoặc Docker Desktop. Chạy từ thư mục gốc của dự án.

```bash
SMTP_HOST=mailpit SMTP_PORT=1025 docker compose --env-file .env.example up -d --build --wait
```

| Dịch vụ             | Địa chỉ                        |
| ------------------- | ------------------------------ |
| Ứng dụng            | http://localhost:3101          |
| Tài liệu API        | http://localhost:3101/api-docs |
| Kiểm tra hệ thống   | http://localhost:3101/health   |
| Mailpit (xem email) | http://localhost:8026          |
| PostgreSQL (từ máy) | localhost:55433                |

Ứng dụng chạy migration trước khi khởi động. Với `SEED_ON_START=true`, dữ liệu mẫu chỉ được nạp khi các bảng nghiệp vụ còn trống. Lệnh chạy lại ở trên áp dụng migration mới và giữ dữ liệu trong volume hiện tại. Kiểm tra tình trạng bằng `docker compose --env-file .env.example ps`.

Để dừng demo và giữ dữ liệu, chạy `docker compose --env-file .env.example down`.

Nếu cổng mặc định đang được dùng, đặt một tên Compose project riêng và các cổng còn trống.

```bash
APP_PORT=3100 APP_URL=http://localhost:3100 DB_PORT_HOST=5433 MAILPIT_UI_PORT=8027 MAILPIT_SMTP_PORT=1027 \
  SMTP_HOST=mailpit SMTP_PORT=1025 docker compose --env-file .env.example -p busticket-demo up -d --build --wait
```

**Lỗi `additional privileges requested: pass "--allow=fs.read=..."`** (Compose bản mới build qua bake): build image trước rồi chạy:

```bash
docker build -t bustiketbookingsystem-app .
SMTP_HOST=mailpit SMTP_PORT=1025 docker compose --env-file .env.example up -d --no-build --wait
```

## Chạy local để phát triển

Yêu cầu: Node.js ≥ 22.23.5 (khuyến nghị Node.js 24) và Docker Compose.

```bash
npm install
cp .env.example .env              # Windows PowerShell: Copy-Item .env.example .env
docker compose up -d db mailpit   # chỉ chạy PostgreSQL + Mailpit
npm run migrate && npm run seed
npm run dev                       # http://localhost:3101, tự reload khi sửa code
```

Nếu đã đổi `DB_PORT_HOST` cho container DB thì sửa `DB_PORT` trong `.env` cho khớp.

**Nếu cổng 5432, 8025 hoặc 1025 đang được dùng**, đổi các cổng host trong `.env`:

```dotenv
DB_PORT=55433
DB_PORT_HOST=55433
SMTP_PORT=1026
MAILPIT_UI_PORT=8026
MAILPIT_SMTP_PORT=1026
```

Sau đó chạy PostgreSQL và Mailpit bằng một Compose project riêng. Project riêng tạo volume DB riêng, tránh dùng nhầm dữ liệu/mật khẩu từ một container cũ mà không cần xóa volume hiện tại:

```bash
docker compose -p busticket-qnhu up -d db mailpit
npm run migrate && npm run seed && npm run dev
```

Nếu `migrate` hoặc `seed` báo lỗi, không chạy tiếp `npm run dev`; sửa kết nối DB trước. Dùng `docker compose -p busticket-qnhu logs db` để xem log PostgreSQL.

## Scripts

| Lệnh                                     | Tác dụng                                       |
| ---------------------------------------- | ---------------------------------------------- |
| `npm run dev`                            | Build Tailwind + chạy server với nodemon       |
| `npm start`                              | Chạy server (production)                       |
| `npm run watch:css`                      | Build lại Tailwind khi sửa trang tĩnh          |
| `npm run migrate`                        | Chạy migration mới                             |
| `npm run migrate:make -- <module> <tên>` | Tạo file migration trong module                |
| `npm run migrate:rollback`               | Rollback batch migration gần nhất              |
| `npm run migrate:status`                 | Xem trạng thái migration                       |
| `npm run seed`                           | Chạy toàn bộ seed                              |
| `npm run seed:make -- <module> <tên>`    | Tạo file seed trong module                     |
| `npm run lint` / `lint:fix`              | Kiểm tra / sửa lỗi ESLint                      |
| `npm run format` / `format:check`        | Định dạng / kiểm tra định dạng code (Prettier) |

## Tài khoản và kịch bản demo

Đăng nhập tại `/auth/login` bằng một trong các tài khoản có sẵn khi nạp dữ liệu mẫu.

| Vai trò          | Email                      | Mật khẩu       | Trang sau khi đăng nhập |
| ---------------- | -------------------------- | -------------- | ----------------------- |
| Quản trị viên    | `admin@busticket.local`    | `Admin@123`    | `/admin/reports`        |
| Nhân viên nhà xe | `staff@busticket.local`    | `Staff@123`    | `/staff`                |
| Khách hàng       | `customer@busticket.local` | `Customer@123` | `/`                     |

1. **Quản trị viên** tạo chuyến còn hơn 24 giờ mới khởi hành tại `/admin/trips/create`. Chọn tuyến và xe đang hoạt động, tự nạp điểm đón/trả, mở bán rồi phân công nhân viên.
2. **Khách hàng** tìm chuyến tại `/trips`, chọn hai ghế và thanh toán giả lập. Mở chi tiết đơn để xem hai QR. Mở Mailpit để xem email vé và hai ảnh QR đính kèm. Khách vãng lai có thể xem chuyến, giá và sơ đồ ghế. Giữ ghế, đặt vé và tra cứu vé của mình yêu cầu đăng nhập.
3. **Nhân viên** mở chuyến được phân công tại `/staff`. Quét QR hoặc nhập mã hành khách rồi xác nhận soát vé. Thử đổi sang ghế trống hoặc hoán đổi ghế. Có thể dùng ô nhập mã khi trình duyệt trên điện thoại truy cập địa chỉ HTTP qua mạng nội bộ. Camera trình duyệt cần HTTPS hoặc `localhost`.
4. **Quản trị viên** mở đơn tại `/admin/bookings` để xem trạng thái soát, email và lịch sử đổi ghế. Hủy đơn khi còn ít nhất 24 giờ đến giờ khởi hành, rồi mở `/admin/reports` để đối chiếu số tiền thu và hoàn.
5. **Khách hàng** bấm bong bóng chat ở góc dưới bên phải để tìm chuyến, tra cứu vé của mình hoặc hỏi chính sách ngay trên trang đang xem.

## Kiểm thử

Để chạy bộ kiểm thử HTTP và PostgreSQL, tạo database riêng có tên kết thúc bằng `_test`. Đặt `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` tương ứng và chạy lệnh dưới đây. Bộ kiểm thử tự áp dụng migration, nạp dữ liệu mẫu khi chưa có chuyến và dọn các đơn, chuyến do kiểm thử tạo.

```bash
DB_NAME=bus_ticket_test npm run test:api
DB_NAME=bus_ticket_test npm run test:booking
```

Kịch bản trình duyệt, cách đối soát số liệu và tiêu chí nghiệm thu Docker nằm trong [docs/booking-test-cases.md](docs/booking-test-cases.md).

## Chatbot Gemini cho demo nội bộ

Mặc định bong bóng chat có ba tác vụ **Tìm chuyến**, **Hỏi chính sách** và **Tra cứu vé**. Khi bật Gemini, tab **Hỏi tự nhiên** nhận câu tiếng Việt tối đa 300 ký tự. Gemini 3.1 Flash-Lite chỉ nhận diện tác vụ từ câu nhập. Express tra chuyến và ghế trống từ PostgreSQL, lấy nội dung từ FAQ hoặc điều khoản, và dùng luồng tra cứu vé có kiểm tra chủ đơn.

1. Thu hồi khóa đã lộ và tạo khóa mới từ dự án Free Tier trong Google AI Studio. Nhập khóa trực tiếp vào `GEMINI_API_KEY` trong `.env` cục bộ và đặt `CHATBOT_AI_ENABLED=true`. Nếu chưa có `.env`, tạo từ `.env.example`. Dùng dữ liệu giả vì Google có thể dùng nội dung Free Tier để cải thiện dịch vụ. Chi phí đầu vào và đầu ra của mô hình là 0 USD trong Free Tier. [Quản lý khóa](https://aistudio.google.com/docs/api-key#leak-response) · [Giá mô hình](https://aistudio.google.com/docs/models/gemini-3.1-flash-lite#pricing) · [Điều khoản Free Tier](https://aistudio.google.com/docs/terms#unpaid-services)
2. Chạy `docker compose up -d --build --wait` để Compose truyền hai biến từ `.env` vào app. Mở địa chỉ `http://localhost:3101` (hoặc cổng `APP_PORT` đã đặt). Compose công bố cổng app trên loopback. Nếu chạy Node trực tiếp, app cũng mặc định lắng nghe trên loopback khi bật AI.
3. Thử một lượt bằng câu `Xe từ Sài Gòn đi Đà Lạt mai?`. Với dữ liệu mẫu còn lịch chạy, bong bóng hiển thị giờ, giá và số ghế trống. Xem `docker compose logs --tail=50 app` để đối chiếu một dòng `chatbot_ai` với thời gian và số token nếu Gemini trả về. Thử `Xe từ Sài Gòn mai?` để kiểm tra ô điểm đến, `Hành lý ký gửi được mấy kg?` để mở nguồn FAQ và `Mở vé tôi đã đặt` để vào biểu mẫu tra cứu.
4. Đặt `CHATBOT_AI_ENABLED=false` và chạy `docker compose up -d --wait app` để nạp lại cấu hình. Tải lại trang và thử ba tác vụ trong bong bóng. Khi chạy Node trực tiếp, khởi động lại tiến trình để đổi cấu hình.

Mỗi tin nhắn phù hợp tạo tối đa một lượt gọi Gemini, với thời gian chờ 12 giây. Khi Gemini quá tải hoặc hết thời gian chờ, chatbot vẫn tra cứu từ dữ liệu của nhà xe cho câu hỏi rõ về hành lý, hoàn hủy vé và câu tìm chuyến dạng “Xe từ … đi … mai?”. Hạn mức trong bộ nhớ là 5 lượt mỗi phút theo IP kết nối và 30 lượt mỗi ngày theo giờ Việt Nam cho mỗi tiến trình. Mã đặt chỗ, email và số điện thoại nhận diện được mở biểu mẫu tra cứu ngay trong app. Chạy kiểm thử với Gemini giả lập bằng `node --test test/chatbot.test.js`.

## Cấu trúc thư mục

```
├── docker-compose.yml, Dockerfile, knexfile.js, .env.example
├── scripts/                        # seed-on-start.js, make-db-file.js (tạo migration/seed theo module)
├── public/                         # file tĩnh: css/, js/app.js (helper AJAX), img/, uploads/
└── src/
    ├── app.js, server.js           # khởi tạo Express, thứ tự middleware
    ├── config/                     # env, database, session, mailer, upload, swagger
    ├── db/                         # knex.js, migrations/ + seeds/ của base
    ├── helpers/handlebars.js       # section, eq, formatCurrency, formatDate, pageUrl, ...
    ├── middlewares/                # csrf, flash, locals, errorHandler, auth (stub - TV1)
    ├── utils/                      # apiResponse, paginate, logger
    ├── routes/system.js            # /health, trang chủ tạm
    ├── styles/tailwind.css         # nguồn Tailwind cho trang tĩnh
    ├── views/                      # CHỈ view dùng chung
    │   ├── layouts/                #   customer.hbs (TV3), admin.hbs (TV2), static.hbs (TV2)
    │   ├── partials/               #   flash, pagination
    │   └── errors/                 #   404, error
    └── modules/                    # FEATURE-BASED: mỗi thành viên một module (tự động mount)
        ├── auth/        (TV1)
        ├── catalog/     (TV2)      #   routes.js, migrations/, seeds/
        │   └── stations/           #   feature: *.routes.js, *.controller.js, *.model.js, *.hbs
        ├── trips/       (TV3)
        ├── bookings/    (TV4)
        └── operations/  (TV5)
```

Chi tiết quy ước Feature-based + MVC: [CONTRIBUTING.md](CONTRIBUTING.md#3-cấu-trúc-thư-mục-feature-based--mvc).
