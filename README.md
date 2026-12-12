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
- 🗂️ Deck builder: lưu nhiều deck, kiểm tra luật xây deck, đánh dấu thẻ còn thiếu, nhập/xuất danh sách dạng text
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

Dữ liệu thẻ (`data/cards.json`) lấy từ [thư viện thẻ chính thức của Riot](https://playriftbound.com/en-us/card-gallery/). Thư viện này không có thẻ promo.

- **Tự động:** GitHub Action `Cập nhật dữ liệu thẻ` chạy mỗi thứ Hai (và ngay khi script thay đổi), tải lại toàn bộ thẻ và mở pull request nếu có thẻ mới. Cần bật **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**.
- **Chạy tay trên GitHub:** tab **Actions** → **Cập nhật dữ liệu thẻ** → **Run workflow**.
- **Chạy trên máy:** `node scripts/fetch-cards.js`

Script sẽ dừng và không ghi đè file nếu tải lỗi hoặc số thẻ giảm bất thường.

## 🏷️ ID thẻ

ID thẻ là mã in trên thẻ (bỏ phần tổng số sau dấu `/`):

| Loại | Ví dụ |
|---|---|
| Thẻ thường | `UNL-121` |
| Alternate art | `UNL-116a` |
| Signature | `UNL-229*` |
| Token / Rune / Starter | `UNL-T01`, `RAD-R01a`, `VEN-SP1` |

Import CSV và ô "Thêm thủ công" chấp nhận cả ID cũ và không phân biệt hoa/thường. Bộ sưu tập lưu theo ID cũ được tự chuyển sang ID mới một lần (bảng chuyển đổi: `data/id-migration.json`).
