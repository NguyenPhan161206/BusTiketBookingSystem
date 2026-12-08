# Mô tả project

- Xây dựng ứng dụng web "Bus Ticket Booking System" – nền tảng đặt vé xe khách liên tỉnh tại Việt Nam, cho phép:
  - Khách hàng tìm chuyến xe với gợi ý điểm đi, điểm đến tự động (autocomplete), lọc và sắp xếp kết quả.
  - Chọn ghế trên sơ đồ ghế trực quan; trạng thái ghế được cập nhật liên tục trong lúc chọn.
  - Đặt vé trọn vẹn: chọn điểm đón/trả, nhập thông tin hành khách, thanh toán (cổng thanh toán giả lập) và nhận vé điện tử qua email; hủy vé theo chính sách.
  - Khách vãng lai có thể xem lịch chạy, giá vé và sơ đồ ghế. Khách hàng đăng nhập để giữ ghế, đặt vé và tra cứu đơn của mình.
  - Mỗi hành khách có một mã QR. Hệ thống gửi một email cho mỗi đơn thanh toán thành công, kèm QR của từng hành khách.
  - Bong bóng chat Trợ lý Bus Ticket hỗ trợ tìm chuyến, tra cứu vé của mình và giải đáp chính sách từ dữ liệu dự án.
  - Quản trị viên quản lý bến xe, tuyến, xe, chuyến, đặt chỗ, tin tức, người dùng; nhân viên soát vé (check-in) hành khách.
  - Thống kê doanh thu, số vé bán, tỉ lệ lấp đầy theo thời gian và theo tuyến.
- Quy mô: nhóm 5 sinh viên. Các chức năng được chia thành 5 nhóm full stack có khối lượng tương đương; mỗi thành viên phụ trách trọn vẹn một nhóm.
- Yêu cầu chung:
  - Ứng dụng web render phía server (SSR) trên nền Node.js, Express.js và PostgreSQL; một số thành phần cập nhật một phần trang bằng AJAX.
  - Giao diện tiếng Việt, responsive trên điện thoại, máy tính bảng và máy tính; ứng dụng chính dùng Bootstrap, các trang tĩnh dùng Tailwind CSS.
  - Ứng dụng khởi chạy được bằng Docker Compose trên máy bất kỳ, có sẵn dữ liệu mẫu để demo; mã nguồn quản lý bằng Git.

## 1. Vai trò người dùng

| Vai trò | Mô tả | Quyền chính |
|---|---|---|
| Khách vãng lai (guest) | Người dùng chưa đăng nhập | Tìm chuyến, xem chi tiết, giá và sơ đồ ghế, đọc tin tức, hỏi trợ lý về chuyến và chính sách. |
| Khách hàng (customer) | Người dùng đã đăng ký và xác thực email | Quản lý hồ sơ, giữ ghế, đặt vé, xem lịch sử, tra cứu và hủy đơn của mình theo chính sách. |
| Nhân viên (staff) | Tài xế hoặc lơ xe được phân công | Xem hành khách và sơ đồ ghế của chuyến phụ trách, tra cứu và soát từng vé, đổi hoặc hoán đổi ghế. |
| Quản trị viên (admin) | Người quản lý hệ thống | Quản lý danh mục, chuyến, đặt chỗ, nội dung và người dùng. Phân công nhân viên, gửi lại email vé, hủy đơn theo chính sách và xem báo cáo. |

## 2. Luồng nghiệp vụ chính

- **Thiết lập hệ thống:** admin đăng nhập → tạo bến xe, điểm đón/trả → tạo tuyến và điểm dừng → khai báo sơ đồ ghế, xe → lập lịch chuyến.
- **Đăng ký tài khoản:** đăng ký → xác thực email → đăng nhập → xem lịch sử đặt vé.
- **Đặt vé (khách hàng):** tìm chuyến → chọn chuyến → chọn ghế → nhập thông tin → thanh toán → nhận vé điện tử.
- **Vận hành chuyến** bắt đầu từ lập lịch, gán xe và cấu hình điểm đón/trả. Khi mở bán, hệ thống ghi sức chứa. Nhân viên được phân công có thể soát từng hành khách và đổi ghế khi chuyến đang mở bán hoặc đã xuất bến. Mã QR của hành khách giữ nguyên qua các lần đổi ghế.
- **Báo cáo vận hành** dùng ngày theo múi giờ `Asia/Ho_Chi_Minh`. Doanh thu thuần bằng tiền thu trừ tiền hoàn theo ngày giao dịch. Vé bán đếm số ghế theo ngày thanh toán. Tỉ lệ lấp đầy lấy ghế đã thanh toán còn hiệu lực chia cho sức chứa theo ngày khởi hành của chuyến mở bán, đã xuất bến hoặc đã hoàn thành.

**Trip lifecycle**

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> active : bus + stops ready
    draft --> cancelled : cancel draft
    active --> cancelled : cancel trip (refund 100%)
    active --> departed : departure time
    departed --> completed : arrived
```

↓ *active trips accept bookings*

**Booking lifecycle**

```mermaid
stateDiagram-v2
    [*] --> pending : hold seats (10 min)
    pending --> expired : hold timeout
    pending --> paid : payment success
    paid --> cancelled : cancel ≥ 24h / trip cancelled
    pending --> cancelled : user cancels
```

Từng hành khách trong đơn đã thanh toán bắt đầu ở trạng thái **Chưa soát**, rồi chuyển thành **Đã soát** khi nhân viên xác nhận.

## 3. Phân chia nhóm chức năng

- Mỗi nhóm chức năng do một thành viên phụ trách từ dữ liệu, xử lý đến giao diện:

| Thành viên | Nhóm chức năng | Phạm vi |
|---|---|---|
| Thành viên 1 | Tài khoản, xác thực và bảo mật | Đăng ký, xác thực email, đăng nhập, quên mật khẩu; hồ sơ, lịch sử đặt vé; phân quyền; quản lý người dùng; bảo mật chung. |
| Thành viên 2 | Danh mục vận hành và nội dung | Giao diện quản trị chung; bến xe, điểm đón/trả, tuyến, sơ đồ ghế, xe; tin tức, khuyến mãi, FAQ, chính sách; trang tĩnh. |
| Thành viên 3 | Lịch chạy và tìm kiếm chuyến | Giao diện khách hàng chung; quản lý chuyến, lập lịch, điểm dừng, vòng đời chuyến; trang chủ, tìm chuyến, chi tiết chuyến. |
| Thành viên 4 | Đặt vé, chọn ghế và thanh toán | Sơ đồ chọn ghế, giữ ghế; quy trình đặt vé; thanh toán giả lập; tra cứu, hủy vé; dữ liệu dùng chung. |
| Thành viên 5 | Vé điện tử, vận hành, báo cáo và trợ lý ảo | Vé điện tử, email vé; quản lý đặt chỗ; soát vé; dashboard, báo cáo; trợ lý ảo; triển khai, kiểm thử tích hợp. |
