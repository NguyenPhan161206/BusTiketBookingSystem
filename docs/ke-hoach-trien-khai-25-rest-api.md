# Hoàn thiện 25 REST API và tích hợp Bus Ticket Booking System

## Mục tiêu

Triển khai 2 API xác thực, 20 API CRUD và 3 API báo cáo theo bảng phân công. Các màn hình nghiệp vụ dùng API cùng origin, dữ liệu nằm trong PostgreSQL và quyền dựa trên session hiện hành. Phát hành kỹ thuật được nghiệm thu trên Docker Compose với dữ liệu giả. Nếu có máy chủ chính thức, phát hành là bước riêng sau nghiệm thu.

## Giai đoạn 1 — Hợp đồng API và luồng mẫu

1. Chụp trạng thái mã nguồn, bảo toàn thay đổi hiện có và chuẩn bị môi trường Node tương thích cùng PostgreSQL kiểm thử riêng có tên kết thúc bằng `_test`.
2. Đánh số 25 endpoint, ghi tham số, quyền, JSON, mã HTTP, màn hình gọi và ca kiểm thử. Chốt #11 là `GET /api/trips/search`, #22 là `POST /api/auth/logout` và #20 là hủy nghiệp vụ có lưu lịch sử. Xác nhận cách tính #20 với giảng viên khi chốt báo cáo.
3. Dùng JSON `{success,data,message}`, mã 201 khi tạo và 200 cho thao tác thành công khác. Dùng 400 cho input sai, 401 khi cần phiên, 403 khi thiếu quyền hoặc CSRF, 404 cho tài nguyên vắng hoặc bị ẩn, 409 khi xung đột.
4. Dùng session cookie và CSRF. Thêm `GET /api/auth/csrf` ngoài bộ 25. Login tạo lại phiên và cấp token mới, logout phá phiên.
5. Dùng `GET /api/routes` làm mẫu từ API, phân trang/Swagger và test HTTP đến màn hình quản trị. Giữ dạng danh sách khi không có query để tương thích.

## Giai đoạn 2 — Hoàn thiện theo phân công

| Số | Cụm | Hợp đồng |
| --- | --- | --- |
| 01–05 | TV1 · Người dùng | GET danh sách và chi tiết, POST tạo, PUT sửa, DELETE vô hiệu hóa tại `/api/users`. Chống mất quyền quản trị do tự vô hiệu hóa hoặc tự hạ quyền. |
| 06–10 | TV2 · Tuyến | GET danh sách và chi tiết, POST, PUT, DELETE tại `/api/routes`. Chặn bến trùng, tuyến trùng và xóa tuyến đã được tham chiếu. |
| 11–15 | TV3 · Chuyến | GET `/api/trips/search`, GET chi tiết, POST, PUT, DELETE tại `/api/trips`. Dùng kiểm tra lịch xe, điểm dừng và vòng đời của service. |
| 16–20 | TV4 · Đơn | GET danh sách và chi tiết, POST giữ ghế, PUT checkout/thanh toán theo `action`, DELETE hủy đơn tại `/api/bookings`. Dùng quyền sở hữu, khóa ghế, bảo toàn giao dịch tài chính. |
| 21–25 | TV5 · Xác thực và báo cáo | POST login/logout tại `/api/auth`. GET revenue, occupancy, customers tại `/api/reports`. Gộp số liệu từng đơn trước khi ghép nhiều bảng. |

Thứ tự hợp nhất là chuẩn chung và xác thực, tuyến/người dùng, chuyến, đơn rồi báo cáo. Mỗi API có Swagger và ít nhất một ca thành công cùng một ca lỗi qua HTTP/PostgreSQL. Kiểm tra hai khách cùng giữ ghế, thanh toán lặp, hủy lặp và đối chiếu số liệu.

## Giai đoạn 3 — Tích hợp và nghiệm thu kỹ thuật

1. Nối đăng nhập, màn hình quản trị, tìm/chọn chuyến, giữ ghế, checkout, thanh toán, hủy và báo cáo vào API. Hiển thị lỗi cho người dùng. Kiểm tra QR, thư vé và soát vé qua các điểm vào hiện có.
2. Chạy suite API, suite đặt vé và chatbot, lint và build CSS. Kiểm tra DB mới và đường nâng cấp từ schema đang có.
3. Khởi động Docker Compose tách riêng và kiểm tra health. Đi qua màn hình thật bằng admin, khách và staff. Xác nhận Network gọi API, phân quyền đúng, số tiền và ghế khớp. Dùng đơn riêng cho ca hủy và ca soát vé.
4. Ghi môi trường, mốc mã nguồn, kết quả và hạn chế. Cổng nghiệm thu là đủ Swagger cho 25 API, tối thiểu 50 ca thành công/lỗi, luồng trình duyệt và đối soát DB đạt.

## Giai đoạn 4 — Sinh viên tự lấy JSON đưa vào báo cáo

Sau nghiệm thu, dùng dữ liệu demo riêng để tự bấm Send trong Postman, giữ cookie và gửi CSRF. Thứ tự là lấy token, đăng nhập admin, chạy CRUD danh mục, mở chuyến, đổi sang phiên khách để đặt/thanh toán/hủy, rồi về phiên admin để xem ba báo cáo. Lưu method, path, vai trò, đầu vào, HTTP status và JSON thực tế. Che cookie, token và dữ liệu xác thực khi đưa vào báo cáo.

## Kết quả nghiệm thu Giai đoạn 3

Mã nguồn nằm trên nhánh local `codex/25-rest-api`, mốc gốc `8c66bda`. Ứng dụng QA chạy bằng Docker Compose project `busticket-api-qa` với Node 24.23.0 và PostgreSQL 17.11. Môi trường QA dùng database mẫu riêng, bộ kiểm thử HTTP dùng database `busticket_api_container_test`.

| Hạng mục | Kết quả |
| --- | --- |
| Swagger chạy trên ứng dụng QA | 25 thao tác có mã #01–#25. `GET /api/auth/csrf` là thao tác hỗ trợ. |
| API trên DB sạch | 50/50 ca thành công và lỗi đạt trong container. Có đối soát quyền, CSRF, giữ ghế đồng thời, giao dịch thu/hoàn và các báo cáo. |
| Tương thích DB có dữ liệu | 50/50 ca đạt trên PostgreSQL tạm đã được migrate và seed từ mốc `8c66bda` trước khi chạy mã mới. |
| Hồi quy đặt vé và chatbot | 14 ca con đạt trong Docker, gồm 6 ca đặt vé và 8 ca chatbot với Gemini giả lập. |
| Chromium | 47 request API quan sát được, bao phủ cả 25 endpoint từ ứng dụng. Luồng admin tạo/sửa/xóa, khách chọn ghế và thanh toán, staff soát vé, hủy đơn và báo cáo đều đạt. Không có lỗi JavaScript hoặc HTTP 5xx trong lượt nghiệm thu. |
| QR, Mailpit và tiền hoàn | Soát vé cập nhật được trạng thái qua API chi tiết đơn. Mailpit nhận thư vé. Hai ghế giá 230.000 đồng được hoàn đúng 460.000 đồng. |
| Kiểm tra mã và health | ESLint, build CSS và `git diff --check` đạt. `/health` trả trạng thái DB hoạt động. |

Ứng dụng QA ở `http://localhost:3187`, Swagger ở `http://localhost:3187/api-docs`, Mailpit ở `http://localhost:8087`. Build online gặp lỗi tải gói npm. Image nghiệm thu được build offline từ image Node 24 có sẵn với các dependency khóa theo `package-lock.json`. Cấu hình QA dùng `SMTP_HOST=mailpit` và `SMTP_PORT=1025` trên mạng Compose. Phạm vi nghiệm thu là ứng dụng local. Giai đoạn tự gửi request và thu JSON cho báo cáo bắt đầu sau bước này.
