# Test case đặt vé xe

Mở [Tìm chuyến](http://127.0.0.1:3104/trips) trên bản demo. Với hai luồng đặt và hủy vé thông thường, chọn chuyến còn hơn 24 giờ mới khởi hành. Với các ca H24, chọn chuyến còn dưới 24 giờ.

- Khách vãng lai: Nguyễn Văn An, `an@example.test`, `0901234567`.
- Tài khoản mẫu: `customer@busticket.local`, mật khẩu `Customer@123`, Nguyễn Văn Khách, `0901000003`.

Ghi lại điều bạn quan sát được ở cột **Kết quả thực tế**. Đánh dấu **Pass** nếu khớp kết quả mong đợi hoặc **Fail** nếu khác.

| Mã | Luồng | Thao tác | Kết quả mong đợi | Kết quả thực tế | Pass/Fail |
| --- | --- | --- | --- | --- | --- |
| VL-01 | Vãng lai | Tìm chuyến còn chỗ và bấm **Chọn ghế & Đặt vé**. | Sơ đồ hiển thị đúng chuyến, giờ khởi hành, giá vé và trạng thái từng ghế. |  |  |
| VL-02 | Vãng lai | Chọn một ghế **Trống**, rồi bấm **Giữ ghế và tiếp tục**. | Màn **Thông tin đặt vé** hiện đúng ghế và đồng hồ giữ ghế tối đa 10 phút. |  |  |
| VL-03 | Vãng lai | Chọn điểm đón/trả, nhập thông tin liên hệ và tên hành khách, rồi bấm **Tiếp tục thanh toán**. | Trang thanh toán hiện mã đặt chỗ, đúng ghế, tên hành khách, điểm đón/trả và tổng tiền. |  |  |
| VL-04 | Vãng lai | Bấm **Thanh toán thành công** và lưu mã đặt chỗ. | Đơn chuyển sang **Đã thanh toán**. Trên sơ đồ, ghế chuyển sang **Đã đặt**. |  |  |
| VL-05 | Vãng lai | Mở [Tra cứu vé](http://127.0.0.1:3104/lookup), nhập mã đặt chỗ và email `an@example.test`. | Mở đúng đơn với trạng thái **Đã thanh toán** và đúng thông tin chuyến, ghế, hành khách. |  |  |
| VL-06 | Vãng lai | Trong chi tiết đơn, bấm **Hủy vé** rồi **Xác nhận hủy vé**. Mở lại sơ đồ ghế. | Đơn chuyển sang **Đã hủy**, hiện khoản **Hoàn tiền giả lập** và ghế trở về **Trống**. |  |  |
| TK-01 | Đăng nhập | Mở [Đăng nhập](http://127.0.0.1:3104/auth/login) và dùng tài khoản mẫu. | Giao diện hiển thị **Nguyễn Văn Khách** và có mục **Lịch sử đặt vé**. |  |  |
| TK-02 | Đăng nhập | Tìm chuyến, chọn ghế trống rồi bấm **Giữ ghế và tiếp tục**. | Ghế được giữ, đồng hồ đếm ngược xuất hiện, họ tên và email liên hệ được điền sẵn. |  |  |
| TK-03 | Đăng nhập | Chọn điểm đón/trả, điền số điện thoại và tên hành khách, rồi bấm **Tiếp tục thanh toán**. | Trang thanh toán hiển thị đúng thông tin đơn và tổng tiền. |  |  |
| TK-04 | Đăng nhập | Bấm **Thanh toán thành công** và lưu mã của đơn mới. | Chi tiết đơn hiển thị **Đã thanh toán**. |  |  |
| TK-05 | Đăng nhập | Mở đơn qua [Lịch sử đặt vé](http://127.0.0.1:3104/account/bookings). Khi vẫn đăng nhập, tra cứu lại bằng mã và email tài khoản. | Cả hai cách đều mở đúng đơn vừa thanh toán. |  |  |
| TK-06 | Đăng nhập | Hủy đơn từ trang chi tiết, rồi kiểm tra lại lịch sử và sơ đồ ghế. | Đơn hiện khoản hoàn tiền giả lập, vẫn có trong lịch sử với trạng thái đã hủy, và ghế trở về **Trống**. |  |  |
| TG-01 | Tranh ghế | Mở cùng chuyến trong một cửa sổ thường và một cửa sổ ẩn danh. Tích cùng một ghế trong cả hai cửa sổ. | Cả hai có thể tích ghế khi ghế còn **Trống**. |  |  |
| TG-02 | Tranh ghế | Bấm **Giữ ghế và tiếp tục** ở cửa sổ A. | A vào màn thông tin đặt vé và thấy đồng hồ giữ ghế. |  |  |
| TG-03 | Tranh ghế | Thử giữ đúng ghế đó ở cửa sổ B. | Chỉ A giữ được ghế. Ở B, ghế bị bỏ chọn khi sơ đồ cập nhật, hoặc hệ thống báo ghế vừa được giữ nếu B gửi trước khi sơ đồ cập nhật. |  |  |
| HH-01 | Hết hạn giữ ghế | Tạo đơn mới, vào màn thanh toán và chờ đồng hồ về 0. | Màn hình hiện **đã hết hạn** và các nút thanh toán bị vô hiệu hóa. |  |  |
| HH-02 | Hết hạn giữ ghế | Tải lại trang thanh toán. | Hệ thống chuyển về chi tiết đơn với trạng thái **Đã hết hạn**. |  |  |
| HH-03 | Hết hạn giữ ghế | Mở lại sơ đồ chuyến và thử giữ ghế cũ. | Ghế trở về **Trống** và có thể giữ lại nếu chưa có người khác chọn. |  |  |
| TT-01 | Thanh toán thất bại | Tạo đơn mới và bấm **Mô phỏng thất bại**. | Trang thanh toán hiển thị thông báo thất bại. Đơn vẫn **Chờ thanh toán**, ghế vẫn **Đang giữ** và đồng hồ tiếp tục đếm. |  |  |
| TT-02 | Thanh toán thất bại | Bấm **Thanh toán thành công** khi đồng hồ vẫn còn thời gian. | Đơn chuyển sang **Đã thanh toán** và ghế chuyển sang **Đã đặt**. |  |  |
| H24-01 | Hủy dưới 24 giờ | Chọn chuyến còn dưới 24 giờ mới khởi hành, rồi đặt vé và thanh toán thành công. | Đơn hiển thị **Đã thanh toán**. |  |  |
| H24-02 | Hủy dưới 24 giờ | Mở chi tiết đơn qua tra cứu hoặc lịch sử đặt vé. Kiểm tra trạng thái ghế. | Trang không có nút **Hủy vé** và hiển thị chính sách hủy trước giờ khởi hành ít nhất 24 giờ. Đơn vẫn **Đã thanh toán**, ghế vẫn **Đã đặt** và không có khoản hoàn tiền. |  |  |
