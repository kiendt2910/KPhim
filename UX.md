# KPhim • Thiết kế trải nghiệm xem phim

## Cơ sở phân tích

Phạm vi gồm giao diện công khai, mô tả chính thức của Netflix và kiểm thử trên KPhim. Không truy cập tài khoản Netflix, mã nguồn nội bộ hay dữ liệu xem của người khác.

- [Netflix mô tả cách xếp hạng](https://help.netflix.com/en/node/100639/) ở ba cấp, gồm chọn hàng, vị trí phim trong hàng và cách trình bày từng phim. Phía trên và bên trái là những vị trí có ưu tiên cao.
- [Hướng dẫn tìm kiếm](https://help.netflix.com/en/node/47765) cho thấy người dùng có thể bắt đầu từ tên, diễn viên hoặc thể loại. Các lối tắt giúp giảm phạm vi tìm kiếm.
- [Thiết kế Netflix cho TV](https://about.netflix.com/en/news/unveiling-our-innovative-new-tv-experience) đưa điều hướng lên phía trên, giúp người xem tìm tính năng và quyết định xem gì ngay khi duyệt. TV có điều khiển từ xa. Trên web cần thêm bàn phím, chuột và cảm ứng.

## Quyết định thiết kế

| Nhu cầu | Thiết kế KPhim | Cách đánh giá |
| --- | --- | --- |
| Muốn xem ngay | Một phim chính có ảnh nền, tóm tắt ngắn, năm, thời lượng, ngôn ngữ và nút phát nổi bật. Cho phép đổi phim thủ công. | Mở trang rồi phát bằng một lần chọn nếu trình duyệt cho phép. Trình phát bên thứ ba có thể yêu cầu bấm phát thêm lần nữa. |
| Cần thêm thông tin | Tách thông tin và lưu phim khỏi thao tác phát. Mở bảng chi tiết tại chỗ. | Đóng bằng Escape hoặc nút đóng. Kiểm tra vị trí cuộn không bị mất. |
| Còn phân vân | Hàng ngang theo chủ đề, phim đã xem và danh sách cá nhân. Hiện tên dưới ảnh để tránh phụ thuộc vào chữ trong poster. | Dùng phím Tab, nút chuyển hàng và vuốt. Không yêu cầu rê chuột để biết tên. |
| Quay lại | Đưa lịch sử lên đầu. Đọc từ trình duyệt. Phim nhúng ngoài chỉ lưu tập đã mở nếu không có sự kiện thời gian. | Lưu, tải lại và mở đúng tập. Không hiển thị phần trăm giả. |
| Đã biết phim muốn tìm | Tìm tên Việt, tên gốc, năm, diễn viên, đạo diễn và thể loại đã có trong dữ liệu. Chuẩn hóa dấu tiếng Việt. | Gõ nhanh, hủy yêu cầu cũ, xem thêm mà không tải toàn bộ danh mục. |
| Nguồn lỗi | Chỉ dùng máy chủ Vietsub, kiểm tra nguồn thay thế trùng phim và mùa. Tách trạng thái có tên phim khỏi trạng thái phát được. | Phim không có nguồn hiển thị giải thích và nút kiểm tra lại. Không vượt giới hạn 403. |

## Khác biệt giữa các thiết bị

Máy tính dùng ảnh nền rộng, chữ bên trái và năm đến sáu phim trên mỗi hàng. Điện thoại đưa ảnh lên trên, nút phát ở dưới và hé lộ phần thẻ kế tiếp để gợi ý thao tác vuốt. Không tự chạy trailer. Tôn trọng thiết lập giảm chuyển động của thiết bị.

## Giới hạn và theo dõi

Danh sách tuyển chọn được biên tập. Gợi ý cùng loại dựa vào loại phim gần nhất trong lịch sử cục bộ. Không có mô hình đề xuất riêng, dữ liệu phổ biến toàn hệ thống hay đồng bộ hồ sơ. Cần thử với người dùng thực tế để đánh giá thời gian tìm phim, tỷ lệ mở đúng tập và tỷ lệ nguồn phát thành công. Không thu thập dữ liệu hành vi từ tài khoản người xem trong bản này.

## Bản cập nhật bộ sưu tập và thể loại

- Danh mục chọn một thẻ đại diện cho mỗi bộ sau khi áp dụng điều kiện lọc. Trang chi tiết cho chuyển mùa hoặc phần. Các mục đã lưu và đã mở vẫn dùng ID từng bản phim.
- Phim bộ có cùng mã chương trình TMDB và số mùa được xác nhận mới được liên kết. Mùa đặc biệt, số mùa xung đột, tên giống nhưng không có mã chung và phim làm lại có mã khác được giữ riêng. Phim điện ảnh dùng danh sách ID đối chiếu trong lib/labels.js. Thứ tự không suy ra từ năm phát hành.
- catalog_meta giữ nhãn bổ sung. Bộ lọc dùng các nhãn chuẩn, không dùng định dạng TV Shows hay phim ngắn làm thể loại. Không có thể loại được xác nhận thì hiển thị trạng thái thiếu dữ liệu.
- Cài mới chạy scripts/labels.sql sau scripts/schema.sql. Sau lần nhập đầy đủ, chạy node scripts/labels.js --apply với DATABASE_URL và hai thư mục đệm metadata. Lệnh này chỉ ghi bảng bổ sung. Đồng bộ hằng ngày bổ sung nhãn cho các phim có trong lô và cập nhật bộ đã nhận diện. Chạy lại bước lập nhãn sau khi cập nhật danh sách bộ điện ảnh hoặc nạp lại toàn kho.
- Kiểm thử logic bằng node --test scripts/labels.test.js. Kiểm thử giao diện bằng node scripts/ui-fixtures.js với Playwright và Chrome cục bộ. Script chặn mọi yêu cầu ngoài địa chỉ giả lập. Kiểm tra API chỉ đọc metadata bằng node scripts/verify-library.js với DATABASE_URL.

### Ưu tiên tiếp theo

1. Đưa nút mở lại tập gần nhất ngay trên thẻ Tiếp tục xem. Chỉ hiển thị thời gian xem khi trình phát thực sự báo vị trí.
2. Bổ sung nguồn phân loại có quyền sử dụng cho các phim thiếu nhãn. Duyệt riêng những bộ thiếu số mùa và phim có nhiều phiên bản.
3. Đo thời gian tìm kiếm p95 trước khi thêm chỉ mục tìm gần đúng. Kiểm tra khả năng điều hướng bàn phím và trình đọc màn hình khi mở bảng chi tiết dài.
