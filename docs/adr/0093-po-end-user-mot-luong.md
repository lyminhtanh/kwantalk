# ADR 0093: phiên PO end-user đi theo một luồng từ danh mục screens

Ngày: 2026-12-10. Nguồn: yêu cầu vận hành — mỗi phiên PO chỉ tập trung một luồng.

## Quyết định

Danh mục screens tại `docs/screen-catalog.md` (30 luồng S01–S30, lập từ code thật trên `origin/main@046e483`) là nguồn duy nhất để chia phiên PO end-user:

- Mỗi phiên PO (novice / cross-platform / long-term dùng chung danh mục) chọn đúng **một** mã `Sxx` theo vòng quay và chỉ đi luồng đó.
- Báo cáo PO phải ghi rõ mã `Sxx` ở đầu báo cáo; báo cáo thiếu mã coi như chưa đúng quy trình.
- Không đi hết mọi màn trong một phiên nữa — việc bao phủ toàn app đạt được bằng vòng quay qua nhiều phiên, không phải bằng một phiên dài.

## Lý do

Một phiên đi hết mọi màn làm loãng chú ý, khó truy vết phát hiện thuộc màn nào, và lặp lại cùng các điểm dễ lẫn mà không sâu. Một luồng/phiên cho phát hiện gọn, truy được tới đúng file nguồn ghi trong danh mục, và vòng quay vẫn bao phủ toàn bộ 30 luồng (8 route + các bề mặt không-route: player stage/mini, practice dialog, guide chat, pomodoro, dialogs, toasts).

## Hệ quả

Khi thêm màn mới, phải bổ sung mã `Sxx` mới vào `docs/screen-catalog.md` trong cùng PR. Phiên PO không tự ý mở rộng phạm vi sang luồng khác; phát hiện ngoài luồng ghi nhận ngắn gọn và chuyển phiên sau xử lý.
