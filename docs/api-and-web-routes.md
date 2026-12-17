# API và route web của Bus Ticket Booking System

Danh sách phản ánh các route Express đã đăng ký trên nhánh `pdui2` tại commit `e3f4591`. Có **12 endpoint JSON** và **95 route web**, tính theo cặp phương thức HTTP và đường dẫn. Bảng web dùng một dòng cho những đường dẫn phục vụ nhiều phương thức.

[Swagger trên bản demo](http://127.0.0.1:3104/api-docs) mô tả 10 endpoint JSON. Hai endpoint chưa có trong Swagger là `GET /health` và `GET /api/seats/:tripId`.

## API JSON

| Phương thức | Đường dẫn | Quyền | Chức năng và tham số |
| --- | --- | --- | --- |
| GET | `/health` | Công khai | Kiểm tra ứng dụng và PostgreSQL. Trả `status`, `db`, `uptime`. |
| GET | `/api/locations` | Công khai | Gợi ý tỉnh, thành phố và bến xe. Nhận `q`, trả tối đa 12 gợi ý. |
| GET | `/api/trips/search` | Công khai | Tìm chuyến đang mở bán. Nhận `from`, `to`, `date`, `timeSlot`, `busType`, `minPrice`, `maxPrice`, `minSeats`, `sort`, `page`, `perPage`. Trả `trips`, `pagination`, `query`. |
| GET | `/api/trips/:id` | Công khai. Chuyến nháp dành cho admin hoặc staff. | Xem chi tiết chuyến, điểm dừng và sơ đồ ghế. |
| GET | `/api/seats/:tripId` | Công khai | Xem mã và trạng thái ghế theo chuyến. Giá trị gồm `available`, `pending`, `paid`, `unavailable`. |
| GET | `/api/stations` | Công khai | Danh sách bến xe đang hoạt động. |
| GET | `/api/stations/:id/points` | Công khai | Danh sách điểm đón/trả theo ID bến xe. |
| GET | `/api/routes` | Công khai | Danh sách tuyến xe đang hoạt động. |
| GET | `/api/buses` | Admin | Danh sách xe đang hoạt động để gán vào chuyến. |
| GET | `/api/seat-layouts/:id` | Công khai | Chi tiết mẫu sơ đồ ghế, gồm loại ghế, số tầng và danh sách ghế. |
| GET | `/api/news` | Công khai | Danh sách tin mới nhất. Nhận `limit`, mặc định là `5`. |
| GET | `/api/faqs` | Công khai | Danh sách câu hỏi thường gặp đang hoạt động. |

Các endpoint `/api/...` trả JSON theo mẫu `{ success, data, message }`. `/health` dùng cấu trúc riêng. [Chuẩn phản hồi API](../src/utils/apiResponse.js)

## Route web

Các yêu cầu `POST` cần token CSRF của phiên. Form gửi trường `_csrf`, còn yêu cầu AJAX có thể gửi header `X-CSRF-Token`. [Middleware CSRF](../src/middlewares/csrf.js)

### Đặt vé, thanh toán và tra cứu

| Phương thức | Đường dẫn | Chức năng |
| --- | --- | --- |
| GET | `/booking/:tripId` | Mở màn chọn ghế. |
| POST | `/booking/:tripId/hold` | Giữ ghế tối đa 10 phút. Nhận `seatCodes`. |
| GET | `/bookings/:code/checkout` | Mở form thông tin đặt vé. |
| POST | `/bookings/:code/checkout` | Lưu thông tin đặt vé. Nhận `pickupStopId`, `dropoffStopId`, `contactName`, `contactEmail`, `contactPhone`, `passengerNames`. |
| GET | `/payment/:code` | Mở màn thanh toán giả lập. |
| POST | `/payment/:code` | Mô phỏng giao dịch. Nhận `outcome` là `success` hoặc `failure`. |
| GET | `/bookings/:code` | Xem chi tiết đơn. |
| POST | `/bookings/:code/cancel` | Hủy đơn. Vé đã thanh toán được tự hủy khi còn ít nhất 24 giờ trước giờ khởi hành. |
| GET | `/lookup` | Mở form tra cứu vé. |
| POST | `/lookup` | Tra cứu bằng `code` và `email`. Vé đặt bằng tài khoản yêu cầu đăng nhập đúng tài khoản. |

Các thao tác trên đơn kiểm tra quyền theo tài khoản hoặc phiên khách vãng lai đã được cấp quyền. [Route đặt vé](../src/modules/bookings/routes.js)

### Trang công khai và tài khoản

| Phương thức | Đường dẫn | Chức năng |
| --- | --- | --- |
| GET | `/` | Trang chủ. |
| GET | `/trips` | Trang tìm chuyến. |
| GET | `/trips/:id` | Trang chi tiết chuyến. Chuyến nháp dành cho admin hoặc staff. |
| GET | `/news` | Danh sách tin. |
| GET | `/news/:slug` | Chi tiết tin. |
| GET | `/pages/faq` | Hỏi đáp. |
| GET | `/pages/about` | Giới thiệu. |
| GET | `/pages/contact` | Liên hệ. |
| GET | `/pages/terms` | Điều khoản. |
| GET | `/pages/privacy` | Chính sách riêng tư. |
| GET, POST | `/auth/register` | Mở form và gửi đăng ký. |
| GET | `/auth/verify-email` | Xác minh email qua liên kết chứa token. |
| GET, POST | `/auth/login` | Mở form và gửi đăng nhập. |
| POST | `/auth/logout` | Đăng xuất. Yêu cầu đăng nhập. |
| GET, POST | `/auth/forgot-password` | Mở form và gửi yêu cầu đặt lại mật khẩu. |
| GET, POST | `/auth/reset-password` | Mở form và lưu mật khẩu mới. |
| GET, POST | `/account/profile` | Xem và cập nhật hồ sơ. Yêu cầu đăng nhập. |
| POST | `/account/change-password` | Đổi mật khẩu. Yêu cầu đăng nhập. |
| GET | `/account/bookings` | Xem lịch sử đặt vé của tài khoản đang đăng nhập. |

### Quản trị danh mục và nội dung

Tất cả đường dẫn `/admin` yêu cầu vai trò admin.

| Phương thức | Đường dẫn | Chức năng |
| --- | --- | --- |
| GET | `/admin` | Chuyển hướng đến danh sách bến xe. |
| GET | `/admin/stations` | Danh sách bến xe. |
| GET, POST | `/admin/stations/create` | Mở form và tạo bản ghi. |
| GET, POST | `/admin/stations/:id/edit` | Mở form và lưu cập nhật. |
| POST | `/admin/stations/:id/delete` | Xóa bản ghi. |
| GET | `/admin/pickup-points` | Danh sách điểm đón/trả. |
| GET, POST | `/admin/pickup-points/create` | Mở form và tạo bản ghi. |
| GET, POST | `/admin/pickup-points/:id/edit` | Mở form và lưu cập nhật. |
| POST | `/admin/pickup-points/:id/delete` | Xóa bản ghi. |
| GET | `/admin/routes` | Danh sách tuyến xe. |
| GET, POST | `/admin/routes/create` | Mở form và tạo bản ghi. |
| GET, POST | `/admin/routes/:id/edit` | Mở form và lưu cập nhật. |
| POST | `/admin/routes/:id/delete` | Xóa bản ghi. |
| GET | `/admin/buses` | Danh sách xe. |
| GET, POST | `/admin/buses/create` | Mở form và tạo bản ghi. |
| GET, POST | `/admin/buses/:id/edit` | Mở form và lưu cập nhật. |
| POST | `/admin/buses/:id/delete` | Xóa bản ghi. |
| GET | `/admin/news` | Danh sách tin tức và khuyến mãi. |
| GET, POST | `/admin/news/create` | Mở form và tạo bản ghi. |
| GET, POST | `/admin/news/:id/edit` | Mở form và lưu cập nhật. |
| POST | `/admin/news/:id/delete` | Xóa bản ghi. |
| GET | `/admin/faqs` | Danh sách câu hỏi thường gặp. |
| GET, POST | `/admin/faqs/create` | Mở form và tạo bản ghi. |
| GET, POST | `/admin/faqs/:id/edit` | Mở form và lưu cập nhật. |
| POST | `/admin/faqs/:id/delete` | Xóa bản ghi. |

### Quản trị sơ đồ ghế và người dùng

| Phương thức | Đường dẫn | Chức năng |
| --- | --- | --- |
| GET | `/admin/seat-layouts` | Danh sách mẫu sơ đồ ghế. |
| GET, POST | `/admin/seat-layouts/create` | Mở form và tạo mẫu. |
| GET | `/admin/seat-layouts/:id` | Xem chi tiết mẫu. |
| POST | `/admin/seat-layouts/:id/delete` | Xóa mẫu. |
| GET | `/admin/users` | Danh sách người dùng. |
| GET, POST | `/admin/users/create` | Mở form và tạo người dùng. |
| GET, POST | `/admin/users/:id` | Xem và cập nhật người dùng. |
| POST | `/admin/users/:id/toggle` | Bật hoặc tắt trạng thái hoạt động của tài khoản. |

### Quản trị chuyến xe và điểm dừng

| Phương thức | Đường dẫn | Chức năng |
| --- | --- | --- |
| GET | `/admin/trips` | Danh sách chuyến. |
| GET, POST | `/admin/trips/create` | Mở form và tạo chuyến. |
| GET, POST | `/admin/trips/schedule` | Mở form và tạo lịch chuyến hàng loạt. |
| GET | `/admin/trips/:id` | Xem chi tiết chuyến. |
| GET, POST | `/admin/trips/:id/edit` | Mở form và lưu sửa chuyến. |
| POST | `/admin/trips/:id/status` | Chuyển trạng thái chuyến. |
| POST | `/admin/trips/:id/delete` | Xóa chuyến khi đủ điều kiện. |
| POST | `/admin/trips/:id/stops` | Thêm điểm dừng. |
| POST | `/admin/trips/:id/stops/auto-populate` | Tự tạo điểm dừng mặc định. |
| POST | `/admin/trips/:id/stops/:stopId/delete` | Xóa một điểm dừng. |

Module `operations` hiện có khung router. Vé điện tử, soát vé, báo cáo và chatbot chưa có endpoint được đăng ký. [Module operations](../src/modules/operations/routes.js)
