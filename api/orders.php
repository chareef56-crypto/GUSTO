<?php
require __DIR__ . DIRECTORY_SEPARATOR . 'common.php';
api_start_session();

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method === 'GET') {
    $db = api_database();
    $code = strtoupper(trim((string) ($_GET['code'] ?? '')));

    if ($code !== '') {
        if (!preg_match('/\AGU-[A-F0-9]{16}\z/', $code)) {
            api_json(['error' => 'ไม่พบคำสั่งซื้อนี้'], 404);
        }
        $statement = $db->prepare('SELECT code, status, total, created_at FROM orders WHERE code = :code LIMIT 1');
        $statement->execute(['code' => $code]);
        $order = $statement->fetch();
        if (!$order) {
            api_json(['error' => 'ไม่พบคำสั่งซื้อนี้ กรุณาตรวจสอบรหัสอีกครั้ง'], 404);
        }
        api_json([
            'order' => [
                'code' => $order['code'],
                'status' => $order['status'],
                'total' => (int) $order['total'],
                'createdAt' => $order['created_at'],
            ],
        ]);
    }

    $user = api_require_user();
    $statement = $db->prepare('SELECT id, code, subtotal, delivery_fee, total, status, created_at FROM orders WHERE user_id = :user_id ORDER BY created_at DESC LIMIT 50');
    $statement->execute(['user_id' => $user['id']]);
    $orders = $statement->fetchAll();
    if (!$orders) {
        api_json(['orders' => []]);
    }

    $orderIds = array_map(static function (array $order): int {
        return (int) $order['id'];
    }, $orders);
    $placeholders = implode(',', array_fill(0, count($orderIds), '?'));
    $itemsStatement = $db->prepare('SELECT order_id, food_id, name, unit_price, quantity FROM order_items WHERE order_id IN (' . $placeholders . ') ORDER BY id');
    $itemsStatement->execute($orderIds);
    $itemsByOrder = [];
    foreach ($itemsStatement->fetchAll() as $item) {
        $orderId = (int) $item['order_id'];
        $itemsByOrder[$orderId][] = [
            'id' => (int) $item['food_id'],
            'name' => $item['name'],
            'price' => (int) $item['unit_price'],
            'qty' => (int) $item['quantity'],
        ];
    }

    $result = [];
    foreach ($orders as $order) {
        $orderId = (int) $order['id'];
        $result[] = [
            'code' => $order['code'],
            'subtotal' => (int) $order['subtotal'],
            'delivery' => (int) $order['delivery_fee'],
            'total' => (int) $order['total'],
            'status' => $order['status'],
            'createdAt' => $order['created_at'],
            'items' => $itemsByOrder[$orderId] ?? [],
        ];
    }
    api_json(['orders' => $result]);
}

if ($method !== 'POST') {
    header('Allow: GET, POST');
    api_json(['error' => 'รูปแบบคำขอไม่ถูกต้อง'], 405);
}

api_require_csrf();
$user = api_require_user();
$data = api_request_data();

$customer = trim((string) ($data['customer'] ?? ''));
$phone = trim((string) ($data['phone'] ?? ''));
$address = trim((string) ($data['address'] ?? ''));
$payment = (string) ($data['payment'] ?? '');
$items = $data['items'] ?? null;

if ($customer === '' || !preg_match('//u', $customer) || api_text_length($customer) > 120) {
    api_json(['error' => 'กรุณากรอกชื่อผู้รับให้ถูกต้อง'], 422);
}
if (!preg_match('/\A\+?[0-9]{8,12}\z/', $phone)) {
    api_json(['error' => 'กรุณากรอกเบอร์โทรศัพท์ให้ถูกต้อง'], 422);
}
if ($address === '' || !preg_match('//u', $address) || api_text_length($address) > 600) {
    api_json(['error' => 'กรุณากรอกที่อยู่จัดส่งให้ถูกต้อง'], 422);
}
if (!in_array($payment, ['ชำระเงินปลายทาง', 'โอนเงินผ่านธนาคาร'], true)) {
    api_json(['error' => 'กรุณาเลือกวิธีชำระเงินที่รองรับ'], 422);
}
if (!is_array($items) || count($items) === 0 || count($items) > 50) {
    api_json(['error' => 'กรุณาเลือกสินค้าในตะกร้าก่อนยืนยันคำสั่งซื้อ'], 422);
}

$quantities = [];
foreach ($items as $item) {
    if (!is_array($item) || !isset($item['id'], $item['qty'])) {
        api_json(['error' => 'รายการสินค้าไม่ถูกต้อง'], 422);
    }
    $id = filter_var($item['id'], FILTER_VALIDATE_INT);
    $quantity = filter_var($item['qty'], FILTER_VALIDATE_INT);
    if ($id === false || $id < 1 || $quantity === false || $quantity < 1 || $quantity > 20) {
        api_json(['error' => 'จำนวนสินค้าต้องอยู่ระหว่าง 1 ถึง 20 ชิ้นต่อเมนู'], 422);
    }
    $quantities[$id] = ($quantities[$id] ?? 0) + $quantity;
    if ($quantities[$id] > 20) {
        api_json(['error' => 'จำนวนสินค้าต้องไม่เกิน 20 ชิ้นต่อเมนู'], 422);
    }
}

$db = api_database();
$ids = array_keys($quantities);
$placeholders = implode(',', array_fill(0, count($ids), '?'));
$menuStatement = $db->prepare('SELECT id, name, price FROM menu_items WHERE id IN (' . $placeholders . ')');
$menuStatement->execute($ids);
$menuItems = [];
foreach ($menuStatement->fetchAll() as $menuItem) {
    $menuItems[(int) $menuItem['id']] = $menuItem;
}
if (count($menuItems) !== count($quantities)) {
    api_json(['error' => 'มีเมนูบางรายการไม่พร้อมให้สั่งซื้อ กรุณาโหลดหน้าใหม่'], 422);
}

$subtotal = 0;
$orderItems = [];
foreach ($quantities as $id => $quantity) {
    $menuItem = $menuItems[$id];
    $price = (int) $menuItem['price'];
    $subtotal += $price * $quantity;
    $orderItems[] = [
        'id' => $id,
        'name' => $menuItem['name'],
        'price' => $price,
        'qty' => $quantity,
    ];
}
$deliveryFee = $subtotal >= 500 ? 0 : 40;
$total = $subtotal + $deliveryFee;

try {
    $db->beginTransaction();
    do {
        $code = 'GU-' . strtoupper(bin2hex(random_bytes(8)));
        $codeCheck = $db->prepare('SELECT 1 FROM orders WHERE code = :code');
        $codeCheck->execute(['code' => $code]);
    } while ($codeCheck->fetchColumn());

    $orderStatement = $db->prepare('INSERT INTO orders (user_id, code, customer_name, phone, address, payment_method, subtotal, delivery_fee, total, status) VALUES (:user_id, :code, :customer_name, :phone, :address, :payment_method, :subtotal, :delivery_fee, :total, :status)');
    $orderStatement->execute([
        'user_id' => $user['id'],
        'code' => $code,
        'customer_name' => $customer,
        'phone' => $phone,
        'address' => $address,
        'payment_method' => $payment,
        'subtotal' => $subtotal,
        'delivery_fee' => $deliveryFee,
        'total' => $total,
        'status' => 'received',
    ]);
    $orderId = (int) $db->lastInsertId();

    $itemStatement = $db->prepare('INSERT INTO order_items (order_id, food_id, name, unit_price, quantity) VALUES (:order_id, :food_id, :name, :unit_price, :quantity)');
    foreach ($orderItems as $item) {
        $itemStatement->execute([
            'order_id' => $orderId,
            'food_id' => $item['id'],
            'name' => $item['name'],
            'unit_price' => $item['price'],
            'quantity' => $item['qty'],
        ]);
    }
    $db->commit();
} catch (PDOException $exception) {
    if ($db->inTransaction()) {
        $db->rollBack();
    }
    error_log('GUSTO order creation failed: ' . $exception->getMessage());
    api_json(['error' => 'บันทึกคำสั่งซื้อไม่สำเร็จ กรุณาลองใหม่'], 500);
}

api_json([
    'message' => 'บันทึกคำสั่งซื้อสำเร็จ',
    'order' => [
        'code' => $code,
        'subtotal' => $subtotal,
        'delivery' => $deliveryFee,
        'total' => $total,
        'status' => 'received',
        'items' => $orderItems,
    ],
], 201);
