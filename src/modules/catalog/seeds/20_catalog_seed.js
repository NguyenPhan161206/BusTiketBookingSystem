/**
 * Seed dữ liệu mẫu cho Module Catalog (Thành viên 2)
 * Số hiệu: 20_catalog_seed.js (Quy ước TV2: 20-39)
 * Seed này là idempotent: xóa dữ liệu cũ trước khi insert để tránh trùng lặp khi chạy lại nhiều lần.
 */

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.seed = async function (knex) {
  // 1. Xóa dữ liệu cũ theo thứ tự ngược lại (để không bị vướng Foreign Key)
  await knex('faqs').del();
  await knex('news').del();
  await knex('buses').del();
  await knex('seat_layouts').del();
  await knex('routes').del();
  await knex('station_points').del();
  await knex('stations').del();

  // Reset sequence ID cho PostgreSQL
  await knex.raw('ALTER SEQUENCE IF EXISTS stations_id_seq RESTART WITH 1');
  await knex.raw('ALTER SEQUENCE IF EXISTS station_points_id_seq RESTART WITH 1');
  await knex.raw('ALTER SEQUENCE IF EXISTS routes_id_seq RESTART WITH 1');
  await knex.raw('ALTER SEQUENCE IF EXISTS seat_layouts_id_seq RESTART WITH 1');
  await knex.raw('ALTER SEQUENCE IF EXISTS buses_id_seq RESTART WITH 1');
  await knex.raw('ALTER SEQUENCE IF EXISTS news_id_seq RESTART WITH 1');
  await knex.raw('ALTER SEQUENCE IF EXISTS faqs_id_seq RESTART WITH 1');

  // 2. Chèn Bến xe (stations)
  const stations = await knex('stations')
    .insert([
      {
        code: 'BX-MIENDONG',
        name: 'Bến xe Miền Đông Mới',
        province: 'TP. Hồ Chí Minh',
        address: '501 Hoàng Hữu Nam, P. Long Bình, TP. Thủ Đức, TP. Hồ Chí Minh',
        phone: '028 3511 6858',
        status: 'active',
      },
      {
        code: 'BX-MIENTAY',
        name: 'Bến xe Miền Tây',
        province: 'TP. Hồ Chí Minh',
        address: '395 Kinh Dương Vương, P. An Lạc, Q. Bình Tân, TP. Hồ Chí Minh',
        phone: '028 3875 2953',
        status: 'active',
      },
      {
        code: 'BX-DALAT',
        name: 'Bến xe Liên tỉnh Đà Lạt',
        province: 'Lâm Đồng',
        address: '01 Tô Hiến Thành, P. 3, TP. Đà Lạt, Lâm Đồng',
        phone: '0263 3822 192',
        status: 'active',
      },
      {
        code: 'BX-NHATRANG',
        name: 'Bến xe Phía Nam Nha Trang',
        province: 'Khánh Hòa',
        address: 'Đường 23/10, X. Vĩnh Trung, TP. Nha Trang, Khánh Hòa',
        phone: '0258 3822 192',
        status: 'active',
      },
      {
        code: 'BX-MYDINH',
        name: 'Bến xe Mỹ Đình',
        province: 'Hà Nội',
        address: 'Số 20 Phạm Hùng, P. Mỹ Đình 2, Q. Nam Từ Liêm, Hà Nội',
        phone: '024 3768 5549',
        status: 'active',
      },
      {
        code: 'BX-SAPA',
        name: 'Bến xe Trung tâm Sa Pa',
        province: 'Lào Cai',
        address: 'Đường Điện Biên Phủ, Thị xã Sa Pa, Lào Cai',
        phone: '0214 3887 888',
        status: 'active',
      },
    ])
    .returning('*');

  const stationMap = {};
  stations.forEach((s) => {
    stationMap[s.code] = s.id;
  });

  // 3. Chèn Điểm đón / trả (station_points)
  await knex('station_points').insert([
    {
      station_id: stationMap['BX-MIENDONG'],
      name: 'Cổng 1 Bến xe Miền Đông Mới',
      address: '501 Hoàng Hữu Nam, TP. Thủ Đức',
      point_type: 'both',
    },
    {
      station_id: stationMap['BX-MIENDONG'],
      name: 'Văn phòng Phạm Ngũ Lão (Trung chuyển)',
      address: '272 Phạm Ngũ Lão, Quận 1, TP. Hồ Chí Minh',
      point_type: 'pickup',
    },
    {
      station_id: stationMap['BX-MIENDONG'],
      name: 'Cây xăng Hàng Xanh (Đón khách)',
      address: 'Ngã tư Hàng Xanh, Bình Thạnh, TP. Hồ Chí Minh',
      point_type: 'pickup',
    },
    {
      station_id: stationMap['BX-DALAT'],
      name: 'Bến xe Liên tỉnh Đà Lạt (Điểm cuối)',
      address: '01 Tô Hiến Thành, TP. Đà Lạt',
      point_type: 'both',
    },
    {
      station_id: stationMap['BX-DALAT'],
      name: 'Bưu điện Trung tâm Đà Lạt',
      address: '14 Trần Phú, P. 3, TP. Đà Lạt',
      point_type: 'dropoff',
    },
    {
      station_id: stationMap['BX-MYDINH'],
      name: 'Cổng chính Bến xe Mỹ Đình',
      address: '20 Phạm Hùng, Q. Nam Từ Liêm, Hà Nội',
      point_type: 'both',
    },
    {
      station_id: stationMap['BX-SAPA'],
      name: 'Bến xe Sa Pa',
      address: 'Đường Điện Biên Phủ, Thị xã Sa Pa',
      point_type: 'both',
    },
  ]);

  // 4. Chèn Tuyến xe (routes)
  await knex('routes').insert([
    {
      name: 'Sài Gòn - Đà Lạt',
      origin_station_id: stationMap['BX-MIENDONG'],
      destination_station_id: stationMap['BX-DALAT'],
      distance_km: 310,
      duration_minutes: 360, // 6 tiếng
      base_price: 320000,
      status: 'active',
    },
    {
      name: 'Đà Lạt - Sài Gòn',
      origin_station_id: stationMap['BX-DALAT'],
      destination_station_id: stationMap['BX-MIENDONG'],
      distance_km: 310,
      duration_minutes: 360,
      base_price: 320000,
      status: 'active',
    },
    {
      name: 'Sài Gòn - Nha Trang',
      origin_station_id: stationMap['BX-MIENDONG'],
      destination_station_id: stationMap['BX-NHATRANG'],
      distance_km: 430,
      duration_minutes: 480, // 8 tiếng
      base_price: 350000,
      status: 'active',
    },
    {
      name: 'Hà Nội - Sa Pa',
      origin_station_id: stationMap['BX-MYDINH'],
      destination_station_id: stationMap['BX-SAPA'],
      distance_km: 320,
      duration_minutes: 330, // 5.5 tiếng
      base_price: 300000,
      status: 'active',
    },
  ]);

  // 5. Chèn Sơ đồ ghế (seat_layouts)
  // Tạo dữ liệu ma trận cho Giường nằm 36 chỗ: Tầng 1 (A01 - A18), Tầng 2 (B01 - B18)
  const sleeperSeats = [];
  for (let i = 1; i <= 18; i += 1) {
    sleeperSeats.push({
      code: `A${i < 10 ? '0' + i : i}`,
      floor: 1,
      row: Math.ceil(i / 3),
      col: ((i - 1) % 3) + 1,
      type: 'standard',
      isActive: true,
    });
    sleeperSeats.push({
      code: `B${i < 10 ? '0' + i : i}`,
      floor: 2,
      row: Math.ceil(i / 3),
      col: ((i - 1) % 3) + 1,
      type: 'standard',
      isActive: true,
    });
  }

  // Tạo dữ liệu cho Limousine 22 phòng: Tầng 1 (A01 - A11), Tầng 2 (B01 - B11)
  const limousineSeats = [];
  for (let i = 1; i <= 11; i += 1) {
    limousineSeats.push({
      code: `VIP-A${i < 10 ? '0' + i : i}`,
      floor: 1,
      row: Math.ceil(i / 2),
      col: ((i - 1) % 2) + 1,
      type: 'vip',
      isActive: true,
    });
    limousineSeats.push({
      code: `VIP-B${i < 10 ? '0' + i : i}`,
      floor: 2,
      row: Math.ceil(i / 2),
      col: ((i - 1) % 2) + 1,
      type: 'vip',
      isActive: true,
    });
  }

  const seatLayouts = await knex('seat_layouts')
    .insert([
      {
        name: 'Giường nằm 36 chỗ (2 tầng)',
        seat_type: 'sleeper',
        total_seats: 36,
        total_floors: 2,
        layout_data: JSON.stringify(sleeperSeats),
      },
      {
        name: 'Limousine 22 phòng VIP (2 tầng)',
        seat_type: 'limousine',
        total_seats: 22,
        total_floors: 2,
        layout_data: JSON.stringify(limousineSeats),
      },
    ])
    .returning('*');

  // 6. Chèn Xe khách (buses)
  await knex('buses').insert([
    {
      plate_number: '51B-234.56',
      name: 'Xe Giường Nằm Express 01',
      bus_type: 'sleeper',
      seat_layout_id: seatLayouts[0].id,
      amenities: JSON.stringify(['wifi', 'air_conditioner', 'water', 'blanket', 'usb_charging']),
      status: 'active',
    },
    {
      plate_number: '51B-345.67',
      name: 'Xe Limousine Cung Điện 02',
      bus_type: 'limousine',
      seat_layout_id: seatLayouts[1].id,
      amenities: JSON.stringify([
        'wifi',
        'air_conditioner',
        'water',
        'blanket',
        'massage_seat',
        'tv',
        'usb_charging',
      ]),
      status: 'active',
    },
    {
      plate_number: '29B-890.12',
      name: 'Xe Tây Bắc Express 01',
      bus_type: 'sleeper',
      seat_layout_id: seatLayouts[0].id,
      amenities: JSON.stringify(['wifi', 'air_conditioner', 'water', 'blanket']),
      status: 'active',
    },
  ]);

  // 7. Chèn Tin tức & Khuyến mãi (news)
  await knex('news').insert([
    {
      title: 'Mở bán vé xe Tết Nguyên Đán 2026 với nhiều ưu đãi',
      slug: 'mo-ban-ve-xe-tet-nguyen-dan-2026',
      summary:
        'Hệ thống chính thức mở cổng bán vé xe Tết 2026 trên tất cả các tuyến trọng điểm với giá vé niêm yết ổn định.',
      content:
        '<p>Nhằm phục vụ nhu cầu về quê đón Tết sum vầy của bà con và du khách, Bus Ticket chính thức mở bán vé xe Tết 2026. Quý khách có thể dễ dàng tìm chuyến, chọn vị trí giường nằm ưng ý và thanh toán an toàn trực tuyến.</p><p>Hệ thống cam kết không tăng giá vé quá quy định và đảm bảo 100% giữ đúng chỗ đã đặt.</p>',
      thumbnail: '/images/news/tet-2026.jpg',
      category: 'promotion',
      status: 'published',
    },
    {
      title: 'Trải nghiệm dòng xe Limousine cung điện di động',
      slug: 'trai-nghiem-dong-xe-limousine-cung-dien',
      summary:
        'Dòng xe Limousine 22 phòng cao cấp mang lại sự riêng tư, êm ái và tiện nghi vượt trội trên mọi nẻo đường.',
      content:
        '<p>Khám phá không gian sang trọng với giường massage bọc da cao cấp, màn hình giải trí riêng biệt, cổng sạc nhanh và rèm che riêng tư. Mỗi hành trình dài giờ đây trở nên thư giãn hơn bao giờ hết.</p>',
      thumbnail: '/images/news/limousine.jpg',
      category: 'news',
      status: 'published',
    },
  ]);

  // 8. Chèn Câu hỏi thường gặp & Chính sách (faqs)
  await knex('faqs').insert([
    {
      question: 'Làm thế nào để đặt vé xe trực tuyến?',
      answer:
        'Bạn chỉ cần nhập điểm xuất phát, điểm đến và ngày đi tại trang chủ. Sau đó chọn chuyến xe phù hợp, chọn vị trí ghế/giường trên sơ đồ trực quan, điền thông tin hành khách và hoàn tất thanh toán.',
      category: 'booking',
      sort_order: 1,
      is_active: true,
    },
    {
      question: 'Tôi có thể đổi hoặc hủy vé đã mua không?',
      answer:
        'Có. Bạn có thể tra cứu vé bằng mã đặt chỗ và thực hiện hủy vé trước giờ khởi hành ít nhất 24 tiếng. Tiền vé sẽ được hoàn trả theo quy định của chính sách hoàn hủy vé.',
      category: 'cancellation',
      sort_order: 2,
      is_active: true,
    },
    {
      question: 'Quy định về hành lý mang theo khi lên xe như thế nào?',
      answer:
        'Mỗi hành khách được mang theo tối đa 20kg hành lý ký gửi và 1 túi xách tay nhỏ gọn. Không mang theo chất dễ cháy nổ, hàng cấm hoặc động vật sống.',
      category: 'luggage',
      sort_order: 3,
      is_active: true,
    },
    {
      question: 'Tôi có cần in vé giấy ra trước khi lên xe không?',
      answer:
        'Không cần thiết. Sau khi đặt vé thành công, hệ thống sẽ gửi vé điện tử (kèm mã QR) vào email của bạn. Bạn chỉ cần xuất trình mã vé trên điện thoại cho nhân viên soát vé tại bến.',
      category: 'general',
      sort_order: 4,
      is_active: true,
    },
  ]);
};
