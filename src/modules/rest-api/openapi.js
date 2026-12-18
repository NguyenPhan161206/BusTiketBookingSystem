const text = { type: 'string' };
const int = { type: 'integer' };
const flag = { type: 'boolean' };
const date = { type: 'string', format: 'date' };
const array = { type: 'array', items: text };
const pager = { page: int, perPage: int };
const reportQuery = { from: date, to: date, routeId: int };
const authBody = { email: text, password: text };
const userBody = { ...authBody, fullName: text, phone: text, role: text, isActive: flag };
const routeBody = {
  name: text,
  origin_station_id: int,
  destination_station_id: int,
  distance_km: int,
  duration_minutes: int,
  base_price: int,
  status: text,
};
const tripBody = {
  route_id: int,
  bus_id: int,
  departure_time: text,
  arrival_time: text,
  price: int,
  status: text,
  notes: text,
  auto_populate_stops: flag,
  publish_now: flag,
};
const bookingBody = {
  action: text,
  outcome: text,
  contactName: text,
  contactEmail: text,
  contactPhone: text,
  pickupStopId: int,
  dropoffStopId: int,
  passengerNames: array,
};

const user = {
  id: 12,
  full_name: 'Nhân viên mẫu',
  email: 'staff@example.com',
  role: 'staff',
  is_active: true,
};
const route = {
  id: 8,
  name: 'Tuyến mẫu',
  origin_station_id: 1,
  destination_station_id: 2,
  base_price: 230000,
  status: 'active',
};
const trip = { id: 45, route_id: 8, bus_id: 2, price: 230000, status: 'active' };
const booking = {
  code: '012345ABCDEF012345ABCDEF',
  trip_id: 45,
  status: 'pending',
  total_amount: 230000,
  seats: [{ seat_code: 'A01' }],
};
const pagination = { page: 1, perPage: 10, total: 1, totalPages: 1 };
const list = (row) => ({ items: [row], pagination });

const groups = [
  {
    tag: 'Users',
    access: 'admin',
    items: [
      [
        'get',
        '/users',
        'Danh sách tài khoản',
        list(user),
        { query: { ...pager, search: text, role: text, status: text, sort: text } },
      ],
      ['get', '/users/{id}', 'Chi tiết tài khoản', user],
      [
        'post',
        '/users',
        'Tạo tài khoản',
        user,
        {
          body: userBody,
          required: ['fullName', 'email', 'password'],
          input: {
            fullName: 'Nhân viên mẫu',
            email: 'staff@example.com',
            password: 'MatKhauDemo',
            role: 'staff',
          },
        },
      ],
      [
        'put',
        '/users/{id}',
        'Sửa tài khoản',
        user,
        { body: userBody, input: { fullName: 'Tên mới' } },
      ],
      ['delete', '/users/{id}', 'Vô hiệu hóa tài khoản', { ...user, is_active: false }],
    ],
  },
  {
    tag: 'Routes',
    access: 'admin',
    items: [
      [
        'get',
        '/routes',
        'Tìm tuyến. Khi không truyền query, trả mảng tuyến đang hoạt động.',
        list(route),
        {
          access: '',
          query: { ...pager, q: text, status: text, sort: text, originId: int, destinationId: int },
        },
      ],
      ['get', '/routes/{id}', 'Chi tiết tuyến', route, { access: '' }],
      [
        'post',
        '/routes',
        'Tạo tuyến',
        route,
        {
          body: routeBody,
          required: ['origin_station_id', 'destination_station_id', 'base_price'],
          input: { origin_station_id: 1, destination_station_id: 2, base_price: 230000 },
        },
      ],
      [
        'put',
        '/routes/{id}',
        'Sửa tuyến',
        route,
        { body: routeBody, input: { base_price: 250000 } },
      ],
      ['delete', '/routes/{id}', 'Xóa tuyến chưa được tham chiếu', { id: 8 }],
    ],
  },
  {
    tag: 'Trips',
    access: 'admin',
    items: [
      [
        'get',
        '/trips/search',
        'Tìm chuyến. Chế độ scope=admin yêu cầu quyền quản trị.',
        { trips: [trip], pagination },
        {
          access: '',
          query: {
            ...pager,
            from: text,
            to: text,
            date,
            view: text,
            timeSlot: text,
            busType: text,
            minSeats: int,
            minPrice: int,
            maxPrice: int,
            sort: text,
            scope: text,
            q: text,
            status: text,
            routeId: int,
            busId: int,
            dateFrom: date,
            dateTo: date,
          },
        },
      ],
      [
        'get',
        '/trips/{id}',
        'Chi tiết chuyến và sơ đồ ghế',
        { trip, stops: [], seatDecks: [] },
        { access: '' },
      ],
      [
        'post',
        '/trips',
        'Tạo chuyến. Giờ theo YYYY-MM-DDTHH:mm tại Việt Nam.',
        { ...trip, status: 'draft' },
        {
          body: tripBody,
          required: ['route_id', 'departure_time', 'price'],
          input: { route_id: 8, bus_id: 2, departure_time: '2027-01-03T08:00', price: 230000 },
        },
      ],
      [
        'put',
        '/trips/{id}',
        'Sửa chuyến. Khi chuyển trạng thái chỉ gửi status.',
        trip,
        { body: tripBody, input: { status: 'active' } },
      ],
      ['delete', '/trips/{id}', 'Xóa chuyến nháp hoặc đã hủy chưa có lịch sử đặt vé', { id: 45 }],
    ],
  },
  {
    tag: 'Bookings',
    access: 'customer, admin',
    items: [
      [
        'get',
        '/bookings',
        'Danh sách đơn đặt vé theo quyền',
        list(booking),
        { query: { ...pager, code: text, tripId: int, day: date, status: text } },
      ],
      [
        'get',
        '/bookings/{code}',
        'Chi tiết đơn, ghế và giao dịch',
        { ...booking, payments: [] },
        { access: 'chủ đơn, admin' },
      ],
      [
        'post',
        '/bookings',
        'Giữ ghế trong 10 phút',
        booking,
        {
          access: 'customer',
          body: { tripId: int, seatCodes: array },
          required: ['tripId', 'seatCodes'],
          input: { tripId: 45, seatCodes: ['A01'] },
        },
      ],
      [
        'put',
        '/bookings/{code}',
        'Lưu checkout hoặc thanh toán giả lập',
        { ...booking, status: 'paid' },
        {
          access: 'chủ đơn',
          body: bookingBody,
          required: ['action'],
          input: { action: 'pay', outcome: 'success' },
          alternate: {
            action: 'checkout',
            contactName: 'Khách mẫu',
            contactEmail: 'customer@example.com',
            contactPhone: '0900000000',
            pickupStopId: 1,
            dropoffStopId: 2,
            passengerNames: ['Khách mẫu'],
          },
        },
      ],
      [
        'delete',
        '/bookings/{code}',
        'Hủy đơn có lưu lịch sử và hoàn tiền theo chính sách',
        { ...booking, status: 'cancelled', payments: [{ kind: 'refund', amount: 230000 }] },
        { access: 'chủ đơn, admin' },
      ],
    ],
  },
  {
    tag: 'Auth',
    access: '',
    items: [
      [
        'post',
        '/auth/login',
        'Đăng nhập và cấp CSRF mới',
        { user: { id: 1, role: 'admin' }, csrfToken: 'new-csrf-token', redirectTo: '/admin' },
        {
          body: authBody,
          required: ['email', 'password'],
          input: { email: 'admin@busticket.local', password: 'Mật khẩu demo' },
        },
      ],
      ['post', '/auth/logout', 'Hủy phiên đăng nhập', null, { access: 'đã đăng nhập' }],
    ],
  },
  {
    tag: 'Reports',
    access: 'admin',
    items: [
      [
        'get',
        '/reports/revenue',
        'Doanh thu và vé bán theo ngày giao dịch',
        {
          total: { collected: 230000, refunded: 0, net: 230000, sold: 1 },
          byRoute: [],
          byDate: [],
        },
        { query: reportQuery },
      ],
      [
        'get',
        '/reports/occupancy',
        'Tỉ lệ lấp đầy theo ngày khởi hành',
        {
          total: { capacity: 10, occupied: 1, occupancy: '10,0%', unknown: 0 },
          byRoute: [],
          byDate: [],
        },
        { query: reportQuery },
      ],
      [
        'get',
        '/reports/customers',
        'Chi tiêu ròng của khách hàng',
        { items: [{ id: 3, full_name: 'Khách mẫu', orders: 1, seats: 1, net: 230000 }] },
        { query: { ...reportQuery, limit: int } },
      ],
    ],
  },
];

const failures = {
  400: 'Dữ liệu đầu vào không hợp lệ.',
  401: 'Vui lòng đăng nhập để tiếp tục.',
  403: 'Bạn không có quyền hoặc CSRF không hợp lệ.',
  404: 'Không tìm thấy dữ liệu trong phạm vi quyền.',
  409: 'Dữ liệu xung đột với trạng thái hiện tại.',
};

function json(example) {
  return { 'application/json': { example } };
}

function addOperation(spec, group, item, index) {
  const [method, path, summary, example, options = {}] = item;
  const access = options.access ?? group.access;
  const write = method !== 'get';
  const parameters = Object.entries(options.query || {}).map(([name, schema]) => ({
    name,
    in: 'query',
    schema,
  }));
  for (const [, name] of path.matchAll(/{(\w+)}/g)) {
    parameters.push({ name, in: 'path', required: true, schema: name === 'id' ? int : text });
  }
  if (write) parameters.push({ name: 'X-CSRF-Token', in: 'header', required: true, schema: text });
  const successCode = method === 'post' && group.tag !== 'Auth' ? 201 : 200;
  const responses = {
    [successCode]: {
      description: 'Thành công',
      content: json({ success: true, data: example, message: null }),
    },
  };
  if (index) {
    const errors = [400];
    if (access || index === 11 || index === 21) errors.push(401);
    if (access || write || [6, 11].includes(index)) errors.push(403);
    if (path.includes('{') || [8, 13, 18].includes(index)) errors.push(404);
    if (write && group.tag !== 'Auth') errors.push(409);
    for (const status of errors) {
      responses[status] = {
        description: failures[status],
        content: json({ success: false, data: null, message: failures[status] }),
      };
    }
  }
  const operation = {
    operationId: index ? 'projectApi' + String(index).padStart(2, '0') : 'sessionCsrf',
    tags: [group.tag],
    summary,
    parameters,
    responses,
    description: access ? 'Quyền ' + access + '. Dùng cookie phiên bts.sid.' : 'Công khai.',
  };
  if (access) operation.security = [{ sessionCookie: [] }];
  if (options.body) {
    const content = {
      schema: {
        type: 'object',
        properties: options.body,
        ...(options.required && { required: options.required }),
      },
    };
    if (options.alternate)
      content.examples = {
        payment: { value: options.input },
        checkout: { value: options.alternate },
      };
    else content.example = options.input;
    operation.requestBody = { required: true, content: { 'application/json': content } };
  }
  spec.paths['/api' + path] ??= {};
  spec.paths['/api' + path][method] = operation;
}

module.exports = function addProjectOperations(spec) {
  spec.components ??= {};
  spec.components.securitySchemes ??= {};
  spec.components.securitySchemes.sessionCookie = { type: 'apiKey', in: 'cookie', name: 'bts.sid' };
  let index = 0;
  for (const group of groups) {
    for (const item of group.items) addOperation(spec, group, item, ++index);
  }
  addOperation(spec, { tag: 'Auth', access: '' }, [
    'get',
    '/auth/csrf',
    'Lấy CSRF cho phiên hiện tại',
    { csrfToken: 'csrf-token' },
  ]);
};
