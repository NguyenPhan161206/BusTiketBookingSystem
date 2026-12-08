const { noticeHours } = require('../../bookings/cancellation-policy');

const cancellationPolicy = {
  title: 'Chính sách hoàn và hủy vé',
  href: '/pages/terms#hoan-huy-ve',
  rules: [
    `Hủy vé đã thanh toán trước giờ khởi hành ít nhất ${noticeHours} giờ được hoàn 100% tiền vé.`,
    `Quyền tự hủy vé đã thanh toán kết thúc khi còn dưới ${noticeHours} giờ trước giờ khởi hành.`,
    'Khi nhà xe hủy chuyến, hệ thống hoàn 100% tiền vé đã thanh toán.',
  ],
};

const seatHoldPolicy = {
  title: 'Giữ ghế và thanh toán',
  href: '/pages/terms#giu-ghe',
  rules: [
    'Mỗi lệnh đặt chỗ được hệ thống giữ ghế tạm thời trong vòng 10 phút. Nếu quá thời gian trên hành khách chưa hoàn tất thanh toán, vé sẽ tự động hết hạn và vị trí ghế sẽ được mở lại cho người khác.',
  ],
};

const checkInPolicy = {
  title: 'Giờ có mặt và soát vé',
  href: '/pages/terms#soat-ve',
  rules: [
    'Hành khách cần có mặt tại bến xe hoặc điểm đón trước giờ khởi hành ít nhất 30 phút để làm thủ tục check-in soát vé. Xuất trình mã vé điện tử trên điện thoại cho nhân viên nhà xe.',
  ],
};

module.exports = { cancellationPolicy, seatHoldPolicy, checkInPolicy };
