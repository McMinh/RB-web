# ⚔️ Riftbound Collection Manager

Trang web quản lý bộ sưu tập thẻ Riftbound TCG.

## 🌐 Demo

https://mcminh.github.io/RB-web/

## ✨ Tính năng

- 📚 Quản lý bộ sưu tập (thêm/xóa/sửa số lượng)
- 🔍 Tìm kiếm thẻ theo tên, domain, rarity
- 📥 Import từ CSV (Excel)
- 📤 Export ra JSON/CSV
- 📊 Thống kê theo domain, rarity, type
- 💾 Lưu trữ cục bộ (LocalStorage)

## 🛠️ Công nghệ

- HTML/CSS/JavaScript thuần
- GitHub Pages (hosting)

## 📖 Hướng dẫn sử dụng

1. Mở trang web
2. Vào tab **Import** → chọn file CSV (hoặc thêm thủ công)
3. Xem bộ sưu tập ở tab **Bộ sưu tập**
4. Dữ liệu tự động lưu trong trình duyệt

## 🔄 Cập nhật dữ liệu thẻ

Dữ liệu thẻ (`data/cards.json`) lấy từ [Riftcodex API](https://riftcodex.com).

- **Tự động:** GitHub Action `Cập nhật dữ liệu thẻ` chạy mỗi thứ Hai, tải lại toàn bộ thẻ và mở pull request nếu có thẻ mới (vd: khi Riftcodex thêm set mới). Cần bật **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**.
- **Chạy tay trên GitHub:** tab **Actions** → **Cập nhật dữ liệu thẻ** → **Run workflow**.
- **Chạy trên máy:** `node scripts/fetch-cards.js`

Script sẽ dừng và không ghi đè file nếu API lỗi hoặc số thẻ giảm bất thường.

## 🏷️ ID thẻ

ID thẻ là mã in trên thẻ (bỏ phần tổng số sau dấu `/`):

| Loại | Ví dụ |
|---|---|
| Thẻ thường | `UNL-121` |
| Alternate art | `UNL-116a` |
| Signature | `UNL-229*` |
| Promo (in chữ P) | `OGN-183-P` |
| Bản Metal trùng mã với bản thường | `OGN-259-P-M` |

Import CSV và ô "Thêm thủ công" chấp nhận cả ID cũ và không phân biệt hoa/thường. Bộ sưu tập lưu theo ID cũ được tự chuyển sang ID mới một lần (bảng chuyển đổi: `data/id-migration.json`).
