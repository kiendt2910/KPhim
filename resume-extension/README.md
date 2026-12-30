# Giữ vị trí xem trên KPhim

1. Dùng Chrome hoặc Edge trên máy tính. Mở `chrome://extensions` hoặc `edge://extensions`.
2. Bật chế độ dành cho nhà phát triển. Bấm **Tải tiện ích đã giải nén** và chọn thư mục chứa tệp manifest.json này.
3. Tải lại KPhim. Khi video đã chạy, thử chuyển nguồn trong cùng tập. Nếu tua thành công, dòng thông báo bên dưới trình phát sẽ hiện mốc vừa khôi phục.

Tiện ích chỉ xử lý video HTML5 có thể tua trên các trình phát được liệt kê trong manifest khi nhúng trực tiếp trong KPhim. Không gửi lịch sử về máy chủ. Thời gian lưu trong bộ nhớ cục bộ của trang theo mã phim và nhãn tập. Đổi trình duyệt hoặc xóa dữ liệu trang sẽ mất các mốc này.

Bản phim chênh thời lượng quá 5% và quá 15 giây sẽ hiện mốc để tự kiểm tra. Không tự tua qua phần kết trong 3 giây cuối. Các bản cắt khác nhau có thể lệch cảnh dù cùng thời gian.

Từ bản 1.1.0, tiện ích nhận biết khi VodPhim hiện “Đang kết nối luồng phát” liên tục 20 giây trong tab đang mở và video chưa sẵn sàng. KPhim chuyển sang VSMOV nếu có cùng tập. Sau khi video sẵn sàng, tiện ích ngừng kiểm tra cho lần mở đó. Khi cập nhật, tải lại tiện ích và trang KPhim.
