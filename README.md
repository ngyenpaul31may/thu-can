# Thu Cân

Web ghi chép và đối soát số ký cân trái cây tại vườn hoặc điểm thu mua. Giao diện hỗ trợ Safari trên iPhone, có thể mở bằng đường link.

## Chạy thử

Yêu cầu Python 3. Từ thư mục dự án, chạy:

```sh
python3 -m http.server 3000 --bind 0.0.0.0 --directory public
```

Mở http://localhost:3000 trên máy chạy server. Nếu mở từ iPhone, cần phục vụ thư mục `public/` qua HTTPS để trình duyệt bật Service Worker.

## GitHub Pages

Workflow `.github/workflows/pages.yml` xuất bản thư mục `public/` khi có commit được đẩy lên nhánh `production`. Trong **Settings → Pages → Build and deployment**, chọn **GitHub Actions** làm nguồn. Sau đó có thể chạy lại workflow từ tab **Actions**. Địa chỉ dự kiến là https://ngyenpaul31may.github.io/thu-can/.

## Ghi cân

1. Mở trang khi có mạng và chờ dòng **Sẵn sàng dùng offline**.
2. Tạo phiên cân, nhập thương lái, loại trái cây và ngày giờ. Có thể đặt đơn giá, bì mặc định và bì theo phân loại.
3. Nhập khối lượng thô bằng bàn phím số. Mỗi lần nhập được lưu nháp trên thiết bị. Bấm **Ghi mã cân** để thêm mã và cộng tổng.
4. Sửa hoặc xóa trong sổ cân. **Hoàn tác** khôi phục thao tác thêm, sửa hoặc xóa gần nhất.
5. Nhập số mã và tổng ký thực của thương lái để xem chênh lệch. Sổ cân chia theo dải 10 mã cố định. Có thể chia sẻ tóm tắt hoặc tải bảng kê CSV.

Khối lượng được lưu theo gram nguyên để tránh sai số khi cộng. Tiền được làm tròn đến đồng trên tổng ký thực của phiên.

## Lưu trữ và offline

IndexedDB lưu các phiên, mã cân, bản nháp và số đối soát ngay trên trình duyệt. Service Worker lưu giao diện để tải lại khi mất mạng. Cần tải trang thành công ít nhất một lần trước khi dùng offline. GitHub Actions gắn mã commit vào phiên bản cache khi triển khai. Khi dùng bản xem thử cục bộ, tăng hậu tố phiên bản trong `public/sw.js` nếu sửa tệp giao diện.

Bản MVP lưu theo thiết bị, trình duyệt và địa chỉ web. Bảng kê CSV lưu số liệu để đối chiếu bên ngoài web. Xóa dữ liệu trang web có thể xóa toàn bộ phiên trên thiết bị. Đồng bộ đám mây, đăng nhập và khôi phục phiên từ tệp nằm ngoài phạm vi bản này.
