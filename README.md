# FreshCart

FreshCart là cửa hàng thực phẩm demo. Dữ liệu sản phẩm lấy từ DummyJSON. Tài khoản, giỏ hàng, sản phẩm đã lưu và đơn demo nằm trong trình duyệt.

## Chạy trên máy

Chạy `npm start` với Node.js 24 trở lên, rồi mở http://127.0.0.1:5050. Có thể dùng VS Code Live Server để mở `index.html`. Dùng cùng địa chỉ và cổng để tiếp tục dùng giỏ và đơn đã lưu.

## Tìm và sửa giao diện

Mở `index.html`. Các phần chính có chú thích và thuộc tính `data-view`, gồm Home, Shop, Product, Saved, Basket, Checkout và Orders. Hộp thoại được đánh dấu bằng `data-dialog`. Tìm `product-card`, `checkout-form`, `modal` hoặc `grocery-chat` để đến đúng phần.

HTML chứa sẵn các mục trong danh sách, form, nút, trạng thái trống và nội dung trang. `js/storefront.js` điền chữ, ảnh, giá và các thuộc tính vào các phần tử đó. Khi một danh sách dài hơn số ô có sẵn, nút Previous và Next thay nội dung trên cùng các ô. Các địa chỉ `/pages/*.html` cũ của cửa hàng vẫn mở được qua máy chủ Node.

## Xem dữ liệu trong Network

- Mở Shop để thấy `GET /products/category/groceries?limit=0`. Chọn Apple để thấy `GET /products/16`.
- `js/catalog.js` áp dụng giá giảm từ API rồi đổi giá sang cent. FreshCart lấy tồn API làm mốc và trừ số lượng đang được giữ bởi đơn demo. Hủy đơn giải phóng số lượng và lượt giao. Biên nhận giữ giá của lúc đặt đơn.
- Nếu DummyJSON mất kết nối, nút Retry catalog cho phép thử lại. Sau lần tải thành công đầu tiên, FreshCart có thể hiển thị danh mục API gần nhất.

## Kiểm tra

```sh
node tests/source-product.cjs
npm install --no-save --package-lock=false jsdom
node tests/startup.cjs
node tests/purchase-flow.cjs
node tests/ui-smoke.cjs
node tests/chat-ux.cjs
```

`tests/startup.cjs` cần máy chủ Node đang chạy. Để thử Groq, đặt `GROQ_API_KEY` trong `.env` riêng rồi khởi động lại. Chat có gợi ý từ danh mục khi Groq không khả dụng.
