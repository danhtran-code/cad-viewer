CAD-Viewer — xem bản vẽ AutoCAD (.dwg / .dxf) trên Linux
==========================================================

CAD-Viewer chỉ dùng để XEM bản vẽ, không chỉnh sửa được. Bản vẽ được đọc ngay trên
máy bạn, không gửi lên mạng.

Có:
  - Xem Model và các sheet Layout, giống thanh tab của AutoCAD
  - Phóng to, thu nhỏ, kéo bản vẽ; bật/tắt layer
  - Hiển thị đúng chữ tiếng Việt Unicode (Arial, Segoe UI, Times New Roman…)
  - Nhấp đúp file .dwg / .dxf trong trình quản lý file (Files) là mở


CÀI ĐẶT
-------
Yêu cầu: Fedora (hoặc Linux có systemd), Python 3, Google Chrome hoặc Chromium.
App chạy trong môi trường ảo Python riêng, được tạo tự động khi cài; không cài gì vào Python của hệ thống.
Lần cài đầu cần có mạng để tải bộ font CAD (~90 MB); gói "-offline" đã kèm sẵn font, không cần mạng.

  1. Giải nén gói:
       tar xf CAD-Viewer-*-linux.tar.gz
  2. Chạy file cài đặt (không cần quyền sudo):
       cd CAD-Viewer-*/
       ./install.sh
  3. Mở app "CAD-Viewer" từ menu ứng dụng, hoặc nhấp đúp một file .dwg / .dxf.

Nếu máy chưa có Chromium, cài thêm bằng lệnh:
       sudo dnf install chromium


FONT CHỮ
--------
Bản vẽ thường dùng font của Windows (Arial, Segoe UI, Times New Roman, .VnTime, VNI…).
Gói KHÔNG kèm sẵn các font này vì đó là font có bản quyền. Để chữ hiển thị giống hệt
AutoCAD, bạn làm như sau:
  1. Chép font từ máy Windows (thư mục C:\Windows\Fonts) vào ~/.local/share/fonts/
  2. Chạy lại ./install.sh

Font nào không có trên máy sẽ được thay bằng font gần giống, vẫn đủ dấu tiếng Việt.


GỠ CÀI ĐẶT
----------
       ~/.local/share/cad-viewer/uninstall.sh
Lệnh này chỉ gỡ app, không xóa bản vẽ hay font của bạn.


GIỚI HẠN
--------
  - Font .ttc chưa dùng được và sẽ được thay bằng font khác.
  - Một số đối tượng đặc biệt (3D solid, đối tượng của plugin) có thể không hiển thị.
  - Độ dày nét in (lineweight) chưa hiển thị đúng như khi in.


GIẤY PHÉP
---------
Xem file LICENSES.txt. Mã nguồn đầy đủ nằm trong thư mục source/.
