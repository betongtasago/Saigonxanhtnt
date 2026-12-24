<p align="center">
  <img src="assets/icon.png" width="96" alt="TSGTNT">
</p>

<h1 align="center">TSGTNT — Quản lý cấp hàng bê tông</h1>

<p align="center">
  <i>Một ứng dụng duy nhất cho đơn hàng, cấp hàng, in phiếu, báo cáo, dữ liệu chuyến và chấm công — chạy trên điện thoại lẫn máy tính, kể cả khi mất mạng.</i>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/M%C3%A1y%20ch%E1%BB%A7-Rust%20%2B%20Axum-155e8c?style=for-the-badge" alt="Rust + Axum">
  <img src="https://img.shields.io/badge/%E1%BB%A8ng%20d%E1%BB%A5ng-C%C3%A0i%20nh%C6%B0%20PWA-157a4a?style=for-the-badge" alt="PWA">
  <img src="https://img.shields.io/badge/Ngo%E1%BA%A1i%20tuy%E1%BA%BFn-L%C3%A0m%20vi%E1%BB%87c%20khi%20m%E1%BA%A5t%20m%E1%BA%A1ng-966200?style=for-the-badge" alt="Offline">
  <img src="https://img.shields.io/badge/B%C3%A1o%20c%C3%A1o-Xu%E1%BA%A5t%20Excel-6a1b9a?style=for-the-badge" alt="Excel">
</p>

> **TSGTNT** đưa toàn bộ quy trình cấp hàng bê tông lên một nền tảng số duy nhất: điều độ, điều hành, kế toán và tài xế cùng làm việc trên một nguồn dữ liệu, thao tác nhanh trên điện thoại, số liệu minh bạch và kiểm soát được ngay trong ngày.

## 🚀 Tính năng nổi bật

| Nhóm tính năng | Điểm mạnh |
| --- | --- |
| **Đơn hàng & cấp hàng** | Tạo, sửa, hủy, sao chép đơn hàng chính và phát sinh; cấp hàng ngay trong đơn; tự điền km, BTTD, tài xế theo xe, loại chuyến lớn/nhỏ; số phiếu riêng theo từng máy; tự lưu nháp đang nhập, không mất dữ liệu khi thoát. |
| **In phiếu & phiếu cân** | In phiếu giao nhận khổ Letter đúng mẫu công ty, có chữ ký người điều hành và dấu **ĐÃ HỦY**; in phiếu cân xe tự tính khối lượng; chụp ảnh phiếu nhanh để gửi Zalo. |
| **Báo cáo & dữ liệu chuyến** | Báo cáo ngày kèm lũy kế tháng, năm; bấm xem chi tiết từng công ty, công trình; xuất Excel đúng bảng đang xem; dữ liệu chuyến tổng hợp theo tài xế và chi tiết chuyến, tìm nhanh, lọc theo xe. |
| **Quản trị & chấm công** | Quản lý công ty, công trình, mác bê tông, tài xế, xe và tài khoản; phân quyền theo vai trò; bảng chấm công theo tháng với thao tác kéo chọn như Excel; lịch sử thao tác có thể khôi phục. |
| **Làm việc khi mất mạng** | Vẫn lập phiếu bình thường khi mạng yếu hoặc mất mạng; phiếu vào hàng đợi trên máy và tự gửi lại khi có mạng; xem, gửi lại hoặc bỏ từng phiếu chờ; mở lại các trang và phiếu đã xem. |
| **Cài như ứng dụng điện thoại** | Thêm vào màn hình chính trên Android và iPhone, mở toàn màn hình như ứng dụng riêng; hướng dẫn cài đặt ngay trong ứng dụng. |

## 🌟 Vì sao nên sử dụng

- **Một nguồn số liệu thống nhất:** giảm ghi chép tay, hạn chế thất lạc phiếu và sai lệch khối lượng giữa các bộ phận.
- **Kiểm soát ngay khi phát sinh:** trạng thái đơn hàng, chuyến xe và báo cáo lấy trực tiếp từ phiếu đã cấp, không phải chờ tổng hợp cuối ngày.
- **Đội hiện trường không bị gián đoạn:** mạng chập chờn vẫn cấp hàng được, dữ liệu tự đồng bộ khi có mạng trở lại.
- **An toàn và phân quyền rõ ràng:** mỗi vai trò chỉ thấy đúng phần việc của mình; dữ liệu lưu tập trung, có kiểm soát truy cập và lịch sử thao tác.
- **Triển khai nhẹ, dễ mở rộng:** chạy ngay trên trình duyệt điện thoại hoặc máy tính, không cần cài đặt phức tạp; nền tảng máy chủ Rust gọn nhẹ, ổn định và dễ bảo trì.

## 🛠️ Nền tảng công nghệ

- **Máy chủ Rust + Axum:** giao diện và nghiệp vụ xử lý trực tiếp, tốc độ nhanh, tiết kiệm tài nguyên.
- **Cơ sở dữ liệu Supabase:** lưu trữ tập trung, phân quyền theo vai trò.
- **PWA + Service Worker:** cài như ứng dụng, hoạt động ngoại tuyến và tự đồng bộ.
- **Xuất Excel .xlsx:** đúng mẫu báo cáo, đúng bảng và bộ lọc đang xem.

---

<p align="center">
  <b>TSGTNT — Vận hành nhanh · Số liệu minh bạch · Kiểm soát chặt chẽ</b><br>
  <i>Công ty Cổ phần SXKD DV Bê tông TSG TNT</i>
</p>
